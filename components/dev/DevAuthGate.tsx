import React, { useState } from 'react';
import { AlertTriangle, KeyRound, Lock, ShieldCheck, ShieldOff, X } from 'lucide-react';
import { claimDevPasscode, loginDevSession } from '../../dev/devApiClient';
import type { DevActionSafetyLevel, DevAuthStatus } from '../../types/devCentre';

interface DevSafetyBannerProps {
  level: DevActionSafetyLevel;
  description: string;
}

export const DevSafetyBanner: React.FC<DevSafetyBannerProps> = ({ level, description }) => {
  const styles: Record<DevActionSafetyLevel, { border: string; label: string; text: string }> = {
    'read-only': {
      border: 'border-sky-400/25 bg-sky-950/25',
      label: 'READ-ONLY INSPECTION',
      text: 'text-sky-300',
    },
    'isolated-test': {
      border: 'border-emerald-400/25 bg-emerald-950/25',
      label: 'ISOLATED TEST SANDBOX',
      text: 'text-emerald-300',
    },
    'live-change': {
      border: 'border-amber-400/35 bg-amber-950/25',
      label: 'LIVE GAME CONFIGURATION',
      text: 'text-amber-300',
    },
    destructive: {
      border: 'border-rose-400/40 bg-rose-950/30',
      label: 'DESTRUCTIVE / RECOVERY OPERATION',
      text: 'text-rose-300',
    },
  };
  const cfg = styles[level];
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${cfg.border}`}>
      <div className="flex items-center gap-2">
        <span className={`font-mono text-[10px] font-bold tracking-wider ${cfg.text}`}>{cfg.label}</span>
        <span className="text-slate-400">·</span>
        <span className="text-slate-200">{description}</span>
      </div>
    </div>
  );
};

interface DevConfirmDialogProps {
  title: string;
  safetyLevel: 'live-change' | 'destructive';
  summary: string;
  details?: string[];
  confirmLabel: string;
  requireTypedPhrase?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const DevConfirmDialog: React.FC<DevConfirmDialogProps> = ({
  title,
  safetyLevel,
  summary,
  details = [],
  confirmLabel,
  requireTypedPhrase,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const [typed, setTyped] = useState('');
  const phraseOk = !requireTypedPhrase || typed.trim().toUpperCase() === requireTypedPhrase.toUpperCase();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4"
    >
      <div
        className={`w-full max-w-md rounded-xl border bg-[#12152e] p-5 text-slate-100 shadow-2xl ${
          safetyLevel === 'destructive' ? 'border-rose-500/50' : 'border-amber-400/45'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className={`h-5 w-5 shrink-0 ${safetyLevel === 'destructive' ? 'text-rose-400' : 'text-amber-400'}`}
            />
            <h3 className="text-sm font-bold text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:bg-white/5 hover:text-white"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-200">{summary}</p>

        {details.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-lg border border-white/10 bg-[#0b0d1f] p-3 text-[11px] text-slate-300">
            {details.map((line, i) => (
              <li key={i}>• {line}</li>
            ))}
          </ul>
        )}

        {requireTypedPhrase && (
          <div className="mt-3 space-y-1">
            <label className="block text-[11px] text-slate-300">
              Type <span className="font-mono font-bold text-rose-300">{requireTypedPhrase}</span> to confirm:
            </label>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requireTypedPhrase}
              className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 font-mono text-xs text-white focus:border-rose-400 focus:outline-none"
            />
          </div>
        )}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[38px] whitespace-nowrap rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-slate-300 hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !phraseOk}
            onClick={onConfirm}
            className={`min-h-[38px] whitespace-nowrap rounded-lg px-4 text-xs font-bold disabled:opacity-40 ${
              safetyLevel === 'destructive'
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

interface DevAuthPromptCardProps {
  authStatus: DevAuthStatus | null;
  onAuthenticated: () => void;
  compact?: boolean;
}

export const DevAuthPromptCard: React.FC<DevAuthPromptCardProps> = ({
  authStatus,
  onAuthenticated,
  compact = false,
}) => {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [actorLabel, setActorLabel] = useState('Lead Developer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFirstRun = Boolean(authStatus?.requiresFirstRunSetup);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isFirstRun && passcode !== confirmPasscode) {
      setError('Passcodes do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = isFirstRun
        ? await claimDevPasscode(passcode, actorLabel)
        : await loginDevSession(passcode, actorLabel);
      if (!res.ok) {
        setError(res.error);
      } else {
        setPasscode('');
        setConfirmPasscode('');
        onAuthenticated();
      }
    } finally {
      setBusy(false);
    }
  };

  if (authStatus?.authenticated) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-400/30 bg-emerald-950/25 px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-emerald-200">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span className="font-semibold">Server Developer Session Verified</span>
          <span className="text-slate-400">·</span>
          <span className="font-mono text-[11px] text-slate-300">{authStatus.actorLabel}</span>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          Token stored in memory only · Auto-expires{' '}
          {authStatus.expiresAt ? new Date(authStatus.expiresAt).toLocaleTimeString() : '4h'}
        </span>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className={`rounded-xl border border-amber-400/35 bg-[#141734] ${compact ? 'p-3.5' : 'p-5'} space-y-3`}
    >
      <div className="flex items-start gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-500/15 text-amber-300">
          {isFirstRun ? <KeyRound className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
        </div>
        <div>
          <h3 className="text-sm font-bold text-white">
            {isFirstRun
              ? 'First-Run Server Developer Setup'
              : 'Server Developer Authorization Required'}
          </h3>
          <p className="mt-0.5 text-xs text-slate-300">
            {isFirstRun
              ? 'Set a server-side Developer Passcode (min 8 chars, salted scrypt hash in LOE_DATA_DIR). Required before saving live overrides, backups, or sandbox rooms.'
              : authStatus?.authMode === 'env_passcode'
                ? 'Authenticate with the server DEV_ADMIN_PASSCODE to unlock live edits, backups, audit logs, and multiplayer sandboxes.'
                : 'Sign in with your claimed server Developer Passcode to unlock privileged Developer Control Centre operations.'}
          </p>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-300">Developer Label</label>
          <input
            type="text"
            value={actorLabel}
            onChange={(e) => setActorLabel(e.target.value)}
            maxLength={48}
            className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-300">
            {isFirstRun ? 'New Developer Passcode (8+ chars)' : 'Developer Passcode'}
          </label>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            required
            minLength={isFirstRun ? 8 : 1}
            autoComplete="off"
            placeholder="••••••••"
            className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
          />
        </div>
        {isFirstRun && (
          <div>
            <label className="block text-[11px] font-medium text-slate-300">Confirm Passcode</label>
            <input
              type="password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              required
              minLength={8}
              autoComplete="off"
              placeholder="••••••••"
              className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-1.5 text-xs font-medium text-rose-300">
          <ShieldOff className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-slate-400">
          Read-only inspection and local isolated simulators work immediately; server mutations require this verified session.
        </span>
        <button
          type="submit"
          disabled={busy || !passcode.trim()}
          className="min-h-[40px] whitespace-nowrap shrink-0 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
        >
          {busy
            ? 'Verifying…'
            : isFirstRun
              ? 'Claim & Authorize Server Dev Access'
              : 'Authorize Developer Session'}
        </button>
      </div>
    </form>
  );
};
