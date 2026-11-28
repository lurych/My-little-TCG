import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
} from 'lucide-react';
import {
  ALL_VALIDATION_CATEGORIES,
  formatValidationReportJson,
  formatValidationReportMarkdown,
  runGameValidationScan,
} from '../../dev/gameValidationScanner';
import type { CardImageOverride } from '../../types/card';
import type {
  ValidationCategory,
  ValidationScanReport,
  ValidationSeverity,
} from '../../types/devCentre';
import { DevSafetyBanner } from './DevAuthGate';

interface DevValidationScannerPanelProps {
  customImages: Record<string, CardImageOverride>;
}

const CATEGORY_LABELS: Record<ValidationCategory, string> = {
  card_database: 'Card Database',
  card_mechanics: 'Card Mechanics',
  story_progression: 'Story & Progression',
  cosmetics_unlockables: 'Cosmetics & Unlockables',
  game_systems: 'Game Systems',
};

const SEVERITY_COLORS: Record<ValidationSeverity, string> = {
  critical: 'text-rose-400',
  high: 'text-orange-300',
  medium: 'text-amber-300',
  low: 'text-sky-300',
  info: 'text-slate-400',
};

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const DevValidationScannerPanel: React.FC<DevValidationScannerPanelProps> = ({
  customImages,
}) => {
  const [report, setReport] = useState<ValidationScanReport | null>(null);
  const [severityFilter, setSeverityFilter] = useState<ValidationSeverity | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<ValidationCategory | 'ALL'>('ALL');
  const [reviewedIds, setReviewedIds] = useState<Record<string, boolean>>({});
  const [hideReviewed, setHideReviewed] = useState(false);
  const [copiedMode, setCopiedMode] = useState<string | null>(null);

  const handleScanAll = () => {
    const next = runGameValidationScan({
      categories: ALL_VALIDATION_CATEGORIES,
      customImages,
    });
    setReport(next);
  };

  const handleScanSingleCategory = (cat: ValidationCategory) => {
    const partial = runGameValidationScan({
      categories: [cat],
      customImages,
    });
    setReport((prev) => {
      if (!prev) return partial;
      const keptFindings = prev.findings.filter((f) => f.category !== cat);
      const merged = [...keptFindings, ...partial.findings];
      const counts: Record<ValidationSeverity, number> = {
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
        info: 0,
      };
      for (const f of merged) counts[f.severity]++;
      return {
        ...prev,
        scannedAt: partial.scannedAt,
        durationMs: partial.durationMs,
        categoriesRun: Array.from(new Set([...prev.categoriesRun, cat])),
        countsBySeverity: counts,
        findings: merged,
        metrics: {
          ...prev.metrics,
          ...partial.metrics,
        },
      };
    });
  };

  const visibleFindings = useMemo(() => {
    if (!report) return [];
    return report.findings.filter((f) => {
      if (severityFilter !== 'ALL' && f.severity !== severityFilter) return false;
      if (categoryFilter !== 'ALL' && f.category !== categoryFilter) return false;
      if (hideReviewed && reviewedIds[f.id]) return false;
      return true;
    });
  }, [report, severityFilter, categoryFilter, hideReviewed, reviewedIds]);

  const handleCopy = async (kind: 'json' | 'md') => {
    if (!report) return;
    const text = kind === 'json' ? formatValidationReportJson(report) : formatValidationReportMarkdown(report);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(kind);
      window.setTimeout(() => setCopiedMode(null), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level="read-only"
        description="Strictly read-only diagnostic audit across Cards, Mechanics, Story/Progression, Cosmetics, and Game Systems — never auto-modifies live data."
      />

      {/* Primary Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121530] p-4">
        <div>
          <h3 className="text-sm font-bold text-white">Comprehensive Game Validation Scanner</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Audits all 1,022 cards, ability compilation, Event placement invariants, quest DAG integrity, cosmetic uniqueness, and runtime stability.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleScanAll}
            className="flex min-h-[42px] whitespace-nowrap shrink-0 items-center gap-2 rounded-lg bg-amber-500 px-5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <ScanSearch className="h-4 w-4" />
            <span>SCAN GAME</span>
          </button>
          {report && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy('md')}
                className="flex min-h-[42px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedMode === 'md' ? 'Copied MD' : 'Copy Markdown'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `loe-validation-${new Date(report.scannedAt).toISOString().slice(0, 10)}.json`,
                    formatValidationReportJson(report),
                    'application/json'
                  )
                }
                className="flex min-h-[42px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export JSON</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Per-Category Re-Run Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Re-run check:</span>
        {ALL_VALIDATION_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => handleScanSingleCategory(cat)}
            className="flex min-h-[34px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/10 bg-[#121530] px-3 text-xs font-medium text-slate-200 hover:border-amber-400/40 hover:text-white"
          >
            <RefreshCw className="h-3 w-3 text-amber-300" />
            <span>{CATEGORY_LABELS[cat]}</span>
          </button>
        ))}
      </div>

      {!report ? (
        <div className="rounded-xl border border-white/10 bg-[#121530] p-10 text-center space-y-2">
          <ShieldCheck className="mx-auto h-8 w-8 text-amber-400/80" />
          <div className="text-sm font-bold text-white">Ready to Scan Legends of Equestria</div>
          <p className="mx-auto max-w-md text-xs text-slate-400">
            Click <strong className="text-amber-300">SCAN GAME</strong> above to execute a full non-destructive audit across all five subsystems.
          </p>
        </div>
      ) : (
        <>
          {/* Severity Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {(['critical', 'high', 'medium', 'low', 'info'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter((prev) => (prev === sev ? 'ALL' : sev))}
                className={`rounded-xl border p-3 text-left transition ${
                  severityFilter === sev
                    ? 'border-amber-400 bg-amber-500/10'
                    : 'border-white/10 bg-[#121530] hover:bg-white/5'
                }`}
              >
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">{sev}</div>
                <div className={`mt-1 font-mono text-xl font-bold tabular-nums ${SEVERITY_COLORS[sev]}`}>
                  {report.countsBySeverity[sev]}
                </div>
              </button>
            ))}
          </div>

          {/* Scan Metrics & Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#121530] px-4 py-2.5 text-xs">
            <div className="text-slate-300 tabular-nums">
              Scanned <strong className="text-white">{report.metrics.totalCardsScanned}</strong> cards ·{' '}
              <strong className="text-white">{report.metrics.questsScanned}</strong> quests ·{' '}
              <strong className="text-white">{report.metrics.cosmeticsScanned}</strong> cosmetics ·{' '}
              <span className="font-mono text-slate-400">{report.durationMs}ms</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as ValidationCategory | 'ALL')}
                className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
              >
                <option value="ALL">Category: All</option>
                {ALL_VALIDATION_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={hideReviewed}
                  onChange={(e) => setHideReviewed(e.target.checked)}
                />
                <span>Hide Reviewed</span>
              </label>
            </div>
          </div>

          {/* Findings List */}
          <div className="rounded-xl border border-white/10 bg-[#121530] divide-y divide-white/5 overflow-hidden">
            {visibleFindings.length === 0 ? (
              <div className="p-8 text-center text-xs text-emerald-300">
                <CheckCircle2 className="mx-auto mb-2 h-6 w-6" />
                Zero matching findings in this filter view.
              </div>
            ) : (
              visibleFindings.map((f) => {
                const reviewed = Boolean(reviewedIds[f.id]);
                return (
                  <div
                    key={f.id}
                    className={`p-4 text-xs space-y-1.5 transition ${reviewed ? 'opacity-55 bg-[#0f1126]' : ''}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-mono text-[10px] font-bold uppercase ${SEVERITY_COLORS[f.severity]}`}>
                            [{f.severity}]
                          </span>
                          <span className="font-bold text-white">{f.title}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {f.affectedSystem} · {f.itemLabel} ({f.itemId})
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={reviewed}
                          onChange={(e) =>
                            setReviewedIds((prev) => ({ ...prev, [f.id]: e.target.checked }))
                          }
                        />
                        <span>Reviewed</span>
                      </label>
                    </div>
                    <p className="text-slate-300">{f.explanation}</p>
                    <div className="text-[11px] text-emerald-300/90">
                      <strong className="text-emerald-200">Suggested Fix:</strong> {f.suggestedFix}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
};
