import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  LogIn,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AuthUser } from '../auth/authClient';
import { CardSleeveArt } from '../components/CardSleeveArt';
import { CardThumbnail } from '../components/CardThumbnail';
import { EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { cardDB } from '../data/cards/cardDatabase';
import { buildLegalStarterDeck, STARTER_DECK_SPECS } from '../data/cards/starterDecks';
import { getSleeveSpec, isSleeveOwned, SLEEVE_CATALOG } from '../data/cosmetics/sleeveCatalog';
import {
  analyzeDeck,
  exportDeckToPonyRecJson,
  exportDeckToPonyRecText,
  exportDeckToText,
  extractPonyRecDeckCode,
  importDeckFromText,
} from '../engine/deckValidation';
import { CardImageOverride, DeckList, KayouCard } from '../types/card';
import { PlayerSaveState } from '../types/rpg';
import { fetchWithTimeout } from '../utils/networkClient';

interface DeckBuilderScreenProps {
  save: PlayerSaveState;
  customImages?: Record<string, CardImageOverride>;
  authUser?: AuthUser | null;
  isSignedIn?: boolean;
  onSaveDeck: (deck: DeckList, setActive?: boolean) => void;
  onDeleteDeck: (deckId: string) => void;
  onSetActiveDeck: (deckId: string) => void;
  onSelectSleeve?: (sleeveId: string) => void;
  onOpenSleeves?: () => void;
  onInspectCard: (card: KayouCard) => void;
  onOpenAuth?: (mode: 'login' | 'register') => void;
}

type BuilderZone = 'main' | 'scene' | 'story' | 'mc';
type BuilderTab = 'edit' | 'analysis' | 'import_export' | 'compare';

const DeckBuilderScreenInner: React.FC<DeckBuilderScreenProps> = ({
  save,
  customImages,
  authUser,
  isSignedIn = false,
  onSaveDeck,
  onDeleteDeck,
  onSetActiveDeck,
  onSelectSleeve,
  onOpenSleeves,
  onInspectCard,
  onOpenAuth,
}) => {
  const initial = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
  const [draft, setDraft] = useState<DeckList>(initial);
  const [zone, setZone] = useState<BuilderZone>('main');
  const [tab, setTab] = useState<BuilderTab>('edit');
  const [search, setSearch] = useState('');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [importText, setImportText] = useState('');
  const [importDeckName, setImportDeckName] = useState('');
  const [exportFormat, setExportFormat] = useState<'ponyrec_text' | 'ponyrec_codes' | 'ponyrec_json' | 'standard'>('ponyrec_text');
  const [copiedExport, setCopiedExport] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [importedDeck, setImportedDeck] = useState<DeckList | null>(null);
  const [importedFormat, setImportedFormat] = useState<string>('');
  const [importedSavedNote, setImportedSavedNote] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState('');
  const [compareDeckId, setCompareDeckId] = useState<string>(save.decks[0]?.id ?? '');

  // Keep draft synchronized if user signs in, logs out, or switches saves
  useEffect(() => {
    const active = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
    if (active) {
      setDraft(structuredClone(active));
    }
    setImportedDeck(null);
    setImportedSavedNote('');
    setCompareDeckId(save.decks[0]?.id ?? '');
  }, [save.profileId]);

  useEffect(() => {
    if (!save.decks.some((d) => d.id === draft.id)) {
      const fallback = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
      if (fallback) setDraft(structuredClone(fallback));
    }
  }, [save.decks, save.activeDeckId, draft.id]);

  const allCards = useMemo(() => cardDB.getAllCards(), []);
  const analysis = useMemo(() => analyzeDeck(draft), [draft]);

  const compareDeck = save.decks.find((d) => d.id === compareDeckId) ?? save.decks[0];
  const compareAnalysis = useMemo(() => (compareDeck ? analyzeDeck(compareDeck) : null), [compareDeck]);

  const switchDeck = (id: string) => {
    const found = save.decks.find((d) => d.id === id);
    if (found) {
      setDraft(structuredClone(found));
      setStatusMsg('');
    }
  };

  const countInDeckByPrinted = (printedNumber: string): number => {
    const ids = [draft.mainCharacterId, ...draft.mainDeckIds, ...draft.sceneDeckIds, ...draft.storyDeckIds];
    let count = 0;
    for (const id of ids) {
      const c = cardDB.getCardById(id);
      if (c?.printedNumber === printedNumber) count++;
    }
    return count;
  };

  const addCardToDraft = (card: KayouCard) => {
    setStatusMsg('');
    if (card.subtype === 'main-character') {
      setDraft({ ...draft, mainCharacterId: card.id });
      return;
    }
    if (card.subtype === 'story') {
      if (draft.storyDeckIds.length >= 4) {
        setStatusMsg('Story Deck already has 4 cards. Remove one first.');
        return;
      }
      setDraft({ ...draft, storyDeckIds: [...draft.storyDeckIds, card.id] });
      return;
    }
    if (card.subtype === 'scene') {
      if (!card.isEveryday && countInDeckByPrinted(card.printedNumber) >= 4) {
        setStatusMsg(`Max 4 copies of ${card.name} (${card.printedNumber}) allowed.`);
        return;
      }
      if (draft.sceneDeckIds.length >= 15) {
        setStatusMsg('Scene Deck already has 15 cards.');
        return;
      }
      setDraft({ ...draft, sceneDeckIds: [...draft.sceneDeckIds, card.id] });
      return;
    }
    if (card.subtype === 'character' || card.subtype === 'event' || card.subtype === 'item') {
      if (countInDeckByPrinted(card.printedNumber) >= 4) {
        setStatusMsg(`Max 4 copies of ${card.name} (${card.printedNumber}) across variants.`);
        return;
      }
      if (draft.mainDeckIds.length >= 50) {
        setStatusMsg('Main Deck already has 50 cards.');
        return;
      }
      setDraft({ ...draft, mainDeckIds: [...draft.mainDeckIds, card.id] });
    }
  };

  const removeOneFromZone = (z: 'main' | 'scene' | 'story', cardId: string) => {
    if (z === 'main') {
      const idx = draft.mainDeckIds.indexOf(cardId);
      if (idx >= 0) {
        const next = [...draft.mainDeckIds];
        next.splice(idx, 1);
        setDraft({ ...draft, mainDeckIds: next });
      }
    } else if (z === 'scene') {
      const idx = draft.sceneDeckIds.indexOf(cardId);
      if (idx >= 0) {
        const next = [...draft.sceneDeckIds];
        next.splice(idx, 1);
        setDraft({ ...draft, sceneDeckIds: next });
      }
    } else {
      const idx = draft.storyDeckIds.indexOf(cardId);
      if (idx >= 0) {
        const next = [...draft.storyDeckIds];
        next.splice(idx, 1);
        setDraft({ ...draft, storyDeckIds: next });
      }
    }
  };

  const catalogPool = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCards
      .filter((c) => {
        if (zone === 'mc' && c.subtype !== 'main-character') return false;
        if (zone === 'main' && !['character', 'event', 'item'].includes(c.subtype)) return false;
        if (zone === 'scene' && c.subtype !== 'scene') return false;
        if (zone === 'story' && c.subtype !== 'story') return false;
        if (ownedOnly && !(save.collection[c.id] > 0)) return false;
        if (q) {
          return (
            c.name.toLowerCase().includes(q) ||
            c.cardNumber.toLowerCase().includes(q) ||
            (c.mainTitle ?? '').toLowerCase().includes(q) ||
            c.keywords.some((k) => k.toLowerCase().includes(q))
          );
        }
        return true;
      })
      .slice(0, 60);
  }, [allCards, zone, ownedOnly, search, save.collection]);

  const summarizeZone = (ids: string[]) => {
    const map = new Map<string, { card: KayouCard; qty: number }>();
    for (const id of ids) {
      const card = cardDB.getCardById(id);
      if (!card) continue;
      const entry = map.get(id);
      if (entry) entry.qty++;
      else map.set(id, { card, qty: 1 });
    }
    return Array.from(map.values()).sort((a, b) => a.card.harmonyCost - b.card.harmonyCost || a.card.name.localeCompare(b.card.name));
  };

  const handleSave = () => {
    onSaveDeck({ ...draft, updatedAt: Date.now() }, true);
    setStatusMsg(
      analysis.isLegal
        ? `Saved legal deck "${draft.name}" and set as active battle deck.`
        : `Saved draft "${draft.name}" (fix ${analysis.issues.length} rule issue(s) before entering battle).`
    );
  };

  const handleDuplicate = () => {
    const copy: DeckList = {
      ...structuredClone(draft),
      id: `deck-${Date.now()}`,
      name: `${draft.name} Copy`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setDraft(copy);
    onSaveDeck(copy, true);
    setStatusMsg(`Duplicated deck as "${copy.name}".`);
  };

  const handleNewFromTemplate = (specId: string) => {
    const template = buildLegalStarterDeck(specId);
    const fresh: DeckList = {
      ...template,
      id: `deck-${Date.now()}`,
      name: `${template.name} Custom`,
    };
    setDraft(fresh);
    onSaveDeck(fresh, true);
    setStatusMsg(`Created new legal deck "${fresh.name}".`);
  };

  const exportedOutput = useMemo(() => {
    if (exportFormat === 'ponyrec_text') return exportDeckToPonyRecText(draft, true);
    if (exportFormat === 'ponyrec_codes') return exportDeckToPonyRecText(draft, false);
    if (exportFormat === 'ponyrec_json') return exportDeckToPonyRecJson(draft);
    return exportDeckToText(draft);
  }, [draft, exportFormat]);

  const handleCopyExport = async () => {
    try {
      await navigator.clipboard.writeText(exportedOutput);
      setCopiedExport(true);
      setTimeout(() => setCopiedExport(false), 2000);
    } catch {
      setStatusMsg('Copy failed — select and copy from the box manually.');
    }
  };

  const handleDownloadExport = () => {
    const isJson = exportFormat === 'ponyrec_json';
    const ext = isJson ? 'json' : 'txt';
    const slug = (draft.name || 'equestria-deck').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deck';
    const blob = new Blob([exportedOutput], { type: isJson ? 'application/json' : 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-ponyrec.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatusMsg(`Downloaded ${slug}-ponyrec.${ext}`);
  };

  const runDeckImport = async (raw: string, fallbackName?: string) => {
    const chosenName = importDeckName.trim() || fallbackName || 'PonyRec Imported Deck';
    let payloadToParse = raw;
    let detectedOverride: string | undefined;

    const ponyrecCode = extractPonyRecDeckCode(raw);
    if (ponyrecCode) {
      setIsImporting(true);
      setImportWarnings([]);
      setStatusMsg(`Fetching PonyRec deck "${ponyrecCode}"...`);
      try {
        const resp = await fetchWithTimeout(`/api/ponyrec/deck/${encodeURIComponent(ponyrecCode)}`, {
          timeoutMs: 8_000,
        });
        const data = await resp.json();
        if (!resp.ok) {
          const errMsg = data?.error || `Could not fetch PonyRec deck "${ponyrecCode}".`;
          setImportWarnings([errMsg]);
          setStatusMsg(errMsg);
          setIsImporting(false);
          return;
        }
        payloadToParse = JSON.stringify(data);
        detectedOverride = 'PonyRec Deck Code / Link';
      } catch {
        const msg = 'Could not reach server to fetch PonyRec deck. Try Export -> Plain Text or DreamTCG on PonyRec.';
        setImportWarnings([msg]);
        setStatusMsg(msg);
        setIsImporting(false);
        return;
      } finally {
        setIsImporting(false);
      }
    }

    const res = importDeckFromText(payloadToParse, chosenName);
    setImportWarnings(res.errors);
    if (res.deck) {
      const uniqueDeck: DeckList = {
        ...res.deck,
        id: `deck-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      const totalCards =
        (uniqueDeck.mainCharacterId ? 1 : 0) +
        uniqueDeck.mainDeckIds.length +
        uniqueDeck.sceneDeckIds.length +
        uniqueDeck.storyDeckIds.length;
      const fmtLabel = detectedOverride ?? res.formatDetected ?? 'Text';
      setDraft(uniqueDeck);
      setImportedDeck(uniqueDeck);
      setImportedFormat(fmtLabel);
      setImportedSavedNote('');
      onSaveDeck(uniqueDeck, false);
      setStatusMsg(
        res.errors.length > 0
          ? `Imported ${totalCards} cards (${fmtLabel}) as "${uniqueDeck.name}" with ${res.errors.length} missing/unrecognized item(s).`
          : `Imported ${totalCards} cards (${fmtLabel}) as "${uniqueDeck.name}"! Review or Save below.`
      );
    } else {
      setImportedDeck(null);
      setImportedSavedNote('');
      setStatusMsg(res.errors[0] || 'Could not parse deck import.');
    }
  };

  const handleSaveImportedDeck = (setActive: boolean) => {
    if (!importedDeck) return;
    const finalName = importedDeck.name.trim() || 'Imported Deck';
    const deckToSave: DeckList = {
      ...importedDeck,
      name: finalName,
      updatedAt: Date.now(),
    };
    setImportedDeck(deckToSave);
    setDraft(deckToSave);
    onSaveDeck(deckToSave, setActive);
    const dest = authUser ? `your account (${authUser.displayName})` : 'browser storage';
    const actionLabel = setActive ? `Saved "${finalName}" to ${dest} and set as Active Battle Deck.` : `Saved "${finalName}" to ${dest}.`;
    setImportedSavedNote(actionLabel);
    setStatusMsg(actionLabel);
  };

  const handleImport = () => {
    void runDeckImport(importText);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
    void runDeckImport(text, baseName);
  };

  const mcCard = cardDB.getCardById(draft.mainCharacterId);

  return (
    <div className="space-y-5">
      {/* Header & Deck Switcher */}
      <EquestriaScreenBanner
        eyebrow="Crystal Castle Archive · Official Kayou Format"
        title="Deck Builder"
        subtitle="1 Main Character · 50 Main · 15 Scene · 4 Story (same title, Stages I–IV)"
        variant="archive"
        compact
        rightSlot={
          <>
            <select
              value={draft.id}
              onChange={(e) => switchDeck(e.target.value)}
              className="min-h-[44px] rounded-xl border border-amber-300/30 bg-[#120b2c]/90 px-3 text-xs font-semibold text-amber-50"
            >
              {save.decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.id === save.activeDeckId ? '(Active)' : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleSave}
              className="equestria-gold-btn flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
            >
              <Save className="h-4 w-4" />
              <span>Save &amp; Equip</span>
            </button>

            <button
              type="button"
              onClick={handleDuplicate}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-300/25 bg-[#1b1140]/85 px-3 text-xs font-semibold text-amber-50 transition hover:border-amber-300/55 hover:bg-white/10"
            >
              <Copy className="h-4 w-4 text-amber-300" />
              <span>Duplicate</span>
            </button>

            {save.decks.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  onDeleteDeck(draft.id);
                  const next = save.decks.find((d) => d.id !== draft.id);
                  if (next) setDraft(next);
                }}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </>
        }
      />

      {/* Deck Name & Legality Banner */}
      <div className="equestria-panel flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="min-h-[42px] min-w-[200px] flex-1 rounded-xl border border-amber-300/25 bg-[#120b2c]/85 px-3 text-sm font-semibold text-amber-50 focus:border-amber-300 focus:outline-none"
            placeholder="Deck Name"
          />
          <div className="flex gap-2 font-mono-num text-xs">
            <span className={draft.mainCharacterId ? 'text-emerald-300' : 'text-rose-300'}>MC {draft.mainCharacterId ? '1/1' : '0/1'}</span>
            <span className="text-violet-400/50">·</span>
            <span className={draft.mainDeckIds.length === 50 ? 'text-emerald-300' : 'text-amber-300'}>Main {draft.mainDeckIds.length}/50</span>
            <span className="text-violet-400/50">·</span>
            <span className={draft.sceneDeckIds.length === 15 ? 'text-emerald-300' : 'text-amber-300'}>Scene {draft.sceneDeckIds.length}/15</span>
            <span className="text-violet-400/50">·</span>
            <span className={draft.storyDeckIds.length === 4 ? 'text-emerald-300' : 'text-amber-300'}>Story {draft.storyDeckIds.length}/4</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
          {analysis.isLegal ? (
            <span className="flex items-center gap-1.5 text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              <span>Tournament Legal</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-rose-300">
              <AlertTriangle className="h-4 w-4" />
              <span>{analysis.issues.length} Legality Issue(s)</span>
            </span>
          )}
        </div>
      </div>

      {/* Equipped Deck Sleeve Strip */}
      <div className="equestria-panel-royal flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-3">
          <CardSleeveArt
            sleeveId={save.activeSleeveId}
            compact
            className="h-14 w-10 shrink-0 border-amber-300/60 shadow"
          />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">
              Equipped Deck Card Sleeve
            </div>
            <div className="font-display text-sm font-bold text-amber-50">
              {getSleeveSpec(save.activeSleeveId).name}
            </div>
            <div className="text-[11px] text-violet-200/80">
              Displayed on your Main Deck, Scene Deck, and face-down cards in solo &amp; multiplayer matches.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onSelectSleeve && (
            <select
              aria-label="Equip card sleeve"
              value={save.activeSleeveId}
              onChange={(e) => onSelectSleeve(e.target.value)}
              className="min-h-[40px] max-w-[230px] rounded-xl border border-amber-300/25 bg-[#120b2c]/90 px-3 text-xs font-semibold text-amber-50 focus:border-amber-300 focus:outline-none"
            >
              {SLEEVE_CATALOG.filter((s) => isSleeveOwned(s.id, save.unlockedSleeves)).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {onOpenSleeves && (
            <button
              type="button"
              onClick={onOpenSleeves}
              className="min-h-[40px] whitespace-nowrap rounded-xl border border-amber-300/40 bg-amber-400/15 px-3.5 text-xs font-bold text-amber-200 transition hover:border-amber-300/70 hover:bg-amber-400/25"
            >
              Browse All Sleeves
            </button>
          )}
        </div>
      </div>

      {!analysis.isLegal && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <div className="font-semibold">Fix before entering battle:</div>
          <ul className="mt-1 list-disc pl-4 space-y-0.5">
            {analysis.issues.map((iss, idx) => (
              <li key={idx}>{iss.message}</li>
            ))}
          </ul>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2">
        {([
          { id: 'edit', label: 'Edit Deck' },
          { id: 'analysis', label: 'Deck Analysis' },
          { id: 'import_export', label: 'Import / Export / Templates' },
          { id: 'compare', label: 'Compare Decks' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[42px] rounded-xl px-4 text-xs font-semibold ${
              tab === t.id
                ? 'bg-amber-500 text-slate-950'
                : 'border border-white/10 bg-[#171436] text-slate-200 hover:bg-white/10'
            }`}
          >
            {t.label}
          </button>
        ))}
        {save.activeDeckId !== draft.id && analysis.isLegal && (
          <button
            type="button"
            onClick={() => {
              onSaveDeck(draft, true);
              onSetActiveDeck(draft.id);
              setStatusMsg(`Set "${draft.name}" as your active battle deck.`);
            }}
            className="min-h-[42px] rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-200"
          >
            Set Active for Battle
          </button>
        )}
      </div>

      {tab === 'edit' && (
        <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Left: Card Browser */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-[#171436] p-4">
            <div className="flex flex-wrap gap-2">
              {([
                { id: 'main', label: 'Main (Char/Event/Item)' },
                { id: 'scene', label: 'Scene (15)' },
                { id: 'story', label: 'Story (4)' },
                { id: 'mc', label: 'Main Character (1)' },
              ] as const).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setZone(z.id)}
                  className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold ${
                    zone === z.id ? 'bg-sky-500 text-slate-950' : 'border border-white/10 bg-slate-950 text-slate-300'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter cards to add..."
                className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
              />
              <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={ownedOnly}
                  onChange={(e) => setOwnedOnly(e.target.checked)}
                  className="h-4 w-4 accent-amber-400"
                />
                <span>Owned Only</span>
              </label>
            </div>

            <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
              {catalogPool.map((card) => {
                const inDeck = countInDeckByPrinted(card.printedNumber);
                const owned = save.collection[card.id] ?? 0;
                return (
                  <div
                    key={card.id}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-slate-950/75 p-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectCard(card)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <CardThumbnail card={card} customImages={customImages} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-white">{card.name}</div>
                        <div className="truncate font-mono-num text-[10px] text-slate-400">
                          {card.cardNumber} · {card.subtype} · Cost {card.harmonyCost}
                          {card.subtype === 'character' ? ` · Insp ${card.inspiration}` : ''}
                          {card.storyStage ? ` · ${card.mainTitle} (Stage ${card.storyStage})` : ''} · Owned {owned}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-xs text-amber-300">
                        {card.isEveryday ? `${inDeck}/∞` : `${inDeck}/4`}
                      </span>
                      <button
                        type="button"
                        onClick={() => addCardToDraft(card)}
                        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400"
                        aria-label={`Add ${card.name}`}
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Current Deck Contents */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#171436] p-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">Main Character</div>
              {mcCard ? (
                <button
                  type="button"
                  onClick={() => onInspectCard(mcCard)}
                  className="mt-1.5 flex w-full items-center justify-between gap-2.5 rounded-xl border border-amber-400/30 bg-slate-950/80 p-2.5 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CardThumbnail card={mcCard} customImages={customImages} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-white">{mcCard.name}</div>
                      <div className="font-mono-num text-[10px] text-slate-400">{mcCard.cardNumber}</div>
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] text-amber-300">Inspect</span>
                </button>
              ) : (
                <div className="mt-1 text-xs text-rose-300">No Main Character selected.</div>
              )}
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                Story Deck ({draft.storyDeckIds.length}/4)
              </div>
              <div className="mt-1.5 space-y-1.5">
                {summarizeZone(draft.storyDeckIds).map(({ card, qty }) => (
                  <div key={card.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/75 px-2.5 py-1.5 text-xs">
                    <button type="button" onClick={() => onInspectCard(card)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-white">
                      <CardThumbnail card={card} customImages={customImages} size="xs" />
                      <span className="truncate">
                        {qty}× Stage {card.storyStage}: {card.subtitle || card.name}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeOneFromZone('story', card.id)}
                      className="ml-2 rounded px-2 py-1 text-rose-300 hover:bg-rose-500/15"
                    >
                      −
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Scene Deck ({draft.sceneDeckIds.length}/15)
              </div>
              <div className="mt-1.5 max-h-36 space-y-1.5 overflow-y-auto">
                {summarizeZone(draft.sceneDeckIds).map(({ card, qty }) => (
                  <div key={card.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/75 px-2.5 py-1.5 text-xs">
                    <button type="button" onClick={() => onInspectCard(card)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-white">
                      <CardThumbnail card={card} customImages={customImages} size="xs" />
                      <span className="truncate">
                        {qty}× {card.name} {card.isEveryday ? '(Everyday)' : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeOneFromZone('scene', card.id)}
                      className="ml-2 rounded px-2 py-1 text-rose-300 hover:bg-rose-500/15"
                    >
                      −
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-purple-300">
                Main Deck ({draft.mainDeckIds.length}/50)
              </div>
              <div className="mt-1.5 max-h-60 space-y-1.5 overflow-y-auto">
                {summarizeZone(draft.mainDeckIds).map(({ card, qty }) => (
                  <div key={card.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/75 px-2.5 py-1.5 text-xs">
                    <button type="button" onClick={() => onInspectCard(card)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-white">
                      <CardThumbnail card={card} customImages={customImages} size="xs" />
                      <span className="truncate">
                        <span className="font-mono-num text-amber-300">{qty}×</span> {card.name}{' '}
                        <span className="font-mono-num text-[10px] text-slate-400">({card.harmonyCost})</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeOneFromZone('main', card.id)}
                      className="ml-2 rounded px-2 py-1 text-rose-300 hover:bg-rose-500/15"
                    >
                      −
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'analysis' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-[#171436] p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <BarChart3 className="h-4 w-4" />
              <span>Curve & Ratio Metrics</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-950/80 p-3">
                <div className="font-mono-num text-xl font-bold text-white">{analysis.consistencyScore}</div>
                <div className="text-[11px] text-slate-400">Consistency</div>
              </div>
              <div className="rounded-xl bg-slate-950/80 p-3">
                <div className="font-mono-num text-xl font-bold text-amber-300">{analysis.avgHarmonyCost}</div>
                <div className="text-[11px] text-slate-400">Avg Cost</div>
              </div>
              <div className="rounded-xl bg-slate-950/80 p-3">
                <div className="font-mono-num text-xl font-bold text-sky-300">{analysis.avgInspiration}</div>
                <div className="text-[11px] text-slate-400">Avg Insp</div>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((cost) => {
                const count = analysis.costCurve[cost] ?? 0;
                const pct = Math.min(100, Math.round((count / 16) * 100));
                return (
                  <div key={cost} className="flex items-center gap-2">
                    <span className="w-12 font-mono-num text-slate-300">Cost {cost}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded bg-slate-950">
                      <div className="h-full bg-gradient-to-r from-amber-400 to-sky-400" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-8 text-right font-mono-num text-white">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#171436] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Strategy Assessment</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{analysis.strategySummary}</p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-slate-950/80 p-2.5">
                <div className="font-mono-num text-base font-bold text-white">{analysis.subtypeCounts.character}</div>
                <div className="text-slate-400">Characters</div>
              </div>
              <div className="rounded-xl bg-slate-950/80 p-2.5">
                <div className="font-mono-num text-base font-bold text-white">{analysis.subtypeCounts.event}</div>
                <div className="text-slate-400">Events</div>
              </div>
              <div className="rounded-xl bg-slate-950/80 p-2.5">
                <div className="font-mono-num text-base font-bold text-white">{analysis.subtypeCounts.item}</div>
                <div className="text-slate-400">Items</div>
              </div>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-300">Key Traits</h4>
              <div className="mt-1 text-xs text-slate-200">
                {analysis.topKeywords.map((k) => `${k.keyword} (${k.count})`).join(' · ') || 'None'}
              </div>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-rose-300">Detected Weaknesses</h4>
              {analysis.weaknesses.length === 0 ? (
                <div className="mt-1 text-xs text-emerald-300">Balanced curve, healthy Character ratio, and solid Everyday Scenes.</div>
              ) : (
                <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-slate-300">
                  {analysis.weaknesses.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'import_export' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-400/25 bg-[#171436] p-4 text-xs text-slate-200">
            <div className="font-semibold text-amber-300">PonyRec & Kayou TCG Deck Bridge</div>
            <p className="mt-1 leading-relaxed text-slate-300">
              Supports <span className="font-semibold text-white">all PonyRec clipboard & export formats</span>: PonyRec <span className="text-amber-200">Plain Text</span>, <span className="text-amber-200">DreamTCG</span>, <span className="text-amber-200">TCGArena</span>, <span className="text-amber-200">Tabletop Simulator (Dino_Dexter &amp; Legacy <code className="text-sky-300">MLPDBTTS|...</code>)</span>, <span className="text-amber-200">PonyRec Deck Codes</span>, and <span className="text-amber-200">Share Links</span>.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* Export Panel */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-[#171436] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Download className="h-4 w-4 text-amber-400" />
                  <span>Export Deck (PonyRec / Share)</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
                {([
                  { id: 'ponyrec_text', label: 'PonyRec Text' },
                  { id: 'ponyrec_codes', label: 'Codes Only' },
                  { id: 'ponyrec_json', label: 'PonyRec JSON' },
                  { id: 'standard', label: 'Standard Text' },
                ] as const).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setExportFormat(fmt.id)}
                    className={`min-h-[38px] rounded-lg px-2.5 text-[11px] font-semibold ${
                      exportFormat === fmt.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'border border-white/15 bg-slate-950 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>

              <textarea
                readOnly
                rows={11}
                value={exportedOutput}
                className="w-full rounded-xl border border-white/15 bg-slate-950 p-3 font-mono-num text-[11px] text-slate-200"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyExport}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  {copiedExport ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copiedExport ? 'Copied!' : 'Copy Decklist'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExport}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-950 px-3 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <Download className="h-4 w-4 text-amber-300" />
                  <span>{exportFormat === 'ponyrec_json' ? 'Download .json' : 'Download .txt'}</span>
                </button>
              </div>
            </div>

            {/* Import Panel */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-[#171436] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Upload className="h-4 w-4 text-sky-400" />
                  <span>Import From PonyRec / Text / JSON</span>
                </div>
                <label className="flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20">
                  <FileUp className="h-3.5 w-3.5" />
                  <span>Upload .txt / .json</span>
                  <input
                    type="file"
                    accept=".txt,.json,.dec,.deck,.csv"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </label>
              </div>

              <input
                type="text"
                value={importDeckName}
                onChange={(e) => setImportDeckName(e.target.value)}
                placeholder="Optional deck name (uses exported name if left blank)"
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
              />

              <textarea
                rows={7}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={`Paste ANY PonyRec export or clipboard copy here:\n• Plain Text / TTS: 4 SD01D-C01 Applejack\n• DreamTCG: === Deck === / 4x Applejack (SD01D-C01)\n• TCGArena: 4 Applejack SD01D-C01\n• TTS Legacy: MLPDBTTS|MC:1:SD01-RR04|...\n• PonyRec Deck Code or https://ponyrec.net/decks/...`}
                className="w-full rounded-xl border border-white/15 bg-slate-950 p-3 font-mono-num text-[11px] text-white"
              />

              <button
                type="button"
                onClick={handleImport}
                disabled={isImporting}
                className="min-h-[44px] w-full rounded-xl bg-sky-500 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
              >
                {isImporting ? 'Fetching PonyRec Deck...' : 'Import Decklist'}
              </button>

              {importedDeck && (
                <div className="space-y-2.5 rounded-xl border border-emerald-400/40 bg-emerald-950/35 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-emerald-200">
                      Imported Ready ({importedFormat})
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-200">
                      MC {importedDeck.mainCharacterId ? '1/1' : '0/1'} · Main {importedDeck.mainDeckIds.length}/50 · Scene {importedDeck.sceneDeckIds.length}/15 · Story {importedDeck.storyDeckIds.length}/4
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-300" htmlFor="imported-deck-save-name">
                      Saved Deck Name
                    </label>
                    <input
                      id="imported-deck-save-name"
                      type="text"
                      value={importedDeck.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        setImportedDeck({ ...importedDeck, name });
                        if (draft.id === importedDeck.id) {
                          setDraft({ ...draft, name });
                        }
                        setImportedSavedNote('');
                      }}
                      className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 text-xs font-semibold text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => handleSaveImportedDeck(false)}
                      className="flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Save Deck</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveImportedDeck(true)}
                      className="flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Save &amp; Equip</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('edit')}
                      className="flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-lg border border-white/15 bg-slate-950 px-3 text-xs font-semibold text-white hover:bg-white/10"
                    >
                      Open in Editor
                    </button>
                  </div>

                  {importedSavedNote && (
                    <div className="text-[11px] font-medium text-emerald-300">{importedSavedNote}</div>
                  )}

                  {!authUser && !isSignedIn && onOpenAuth && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px] text-slate-300">
                      <span>Playing as Guest (saved in this browser only).</span>
                      <button
                        type="button"
                        onClick={() => onOpenAuth('register')}
                        className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:underline"
                      >
                        <LogIn className="h-3 w-3" />
                        <span>Sign In / Create Account to sync decks</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {importWarnings.length > 0 && (
                <div className="max-h-28 overflow-y-auto rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                  <div className="font-semibold">Import Notes ({importWarnings.length}):</div>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {importWarnings.slice(0, 8).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="border-t border-white/10 pt-3">
                <div className="text-xs font-semibold text-amber-300">Create From Official Starter Archetype</div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {STARTER_DECK_SPECS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleNewFromTemplate(s.id)}
                      className="min-h-[40px] rounded-lg border border-white/15 bg-slate-950 px-2.5 text-left text-[11px] font-medium text-white hover:border-amber-400"
                    >
                      + {s.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'compare' && compareDeck && compareAnalysis && (
        <div className="rounded-2xl border border-white/10 bg-[#171436] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Deck-to-Deck Comparison</h3>
            <select
              value={compareDeckId}
              onChange={(e) => setCompareDeckId(e.target.value)}
              className="min-h-[40px] rounded-lg border border-white/15 bg-slate-950 px-3 text-xs text-white"
            >
              {save.decks.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="font-semibold text-amber-300">{draft.name}</div>
            <div className="text-slate-400">Metric</div>
            <div className="font-semibold text-sky-300">{compareDeck.name}</div>

            <div className="rounded bg-slate-950 p-2 font-mono-num">{analysis.consistencyScore}</div>
            <div className="p-2 text-slate-400">Consistency</div>
            <div className="rounded bg-slate-950 p-2 font-mono-num">{compareAnalysis.consistencyScore}</div>

            <div className="rounded bg-slate-950 p-2 font-mono-num">{analysis.avgHarmonyCost}</div>
            <div className="p-2 text-slate-400">Avg Cost</div>
            <div className="rounded bg-slate-950 p-2 font-mono-num">{compareAnalysis.avgHarmonyCost}</div>

            <div className="rounded bg-slate-950 p-2 font-mono-num">{analysis.avgInspiration}</div>
            <div className="p-2 text-slate-400">Avg Insp</div>
            <div className="rounded bg-slate-950 p-2 font-mono-num">{compareAnalysis.avgInspiration}</div>

            <div className="rounded bg-slate-950 p-2 font-mono-num">{analysis.subtypeCounts.character}</div>
            <div className="p-2 text-slate-400">Characters</div>
            <div className="rounded bg-slate-950 p-2 font-mono-num">{compareAnalysis.subtypeCounts.character}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export const DeckBuilderScreen = React.memo(DeckBuilderScreenInner);

