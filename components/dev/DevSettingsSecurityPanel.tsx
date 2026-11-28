import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, LogOut, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import {
  fetchDevAuditLog,
  logoutDevSession,
  rotateDevPasscode,
} from '../../dev/devApiClient';
import type { DevAuditLogEntry, DevAuthStatus } from '../../types/devCentre';
import { DevAuthPromptCard, DevSafetyBanner } from './DevAuthGate';

interface DevSettingsSecurityPanelProps {
  authStatus: DevAuthStatus | null;
  onRefreshAuth: () => void;
  onLockDeveloperMode: () => void;
}

export const DevSettingsSecurityPanel: React.FC<DevSettingsSecurityPanelProps> = ({
  authStatus,
  onRefreshAuth,
  onLockDeveloperMode,
}) => {
  const [auditEntries, setAuditEntries] = useState<DevAuditLogEntry[]>([]);
  const [search, setSearch] = useState('');
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [rotateMsg, setRotateMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAudit = async () => {
    if (!authStatus?.authenticated) return;
    const res = await fetchDevAuditLog(200);
    if (res.ok) setAuditEntries(res.data.entries);
  };

  useEffect(() => {
    void loadAudit();
  }, [authStatus?.authenticated]);

  const filteredAudit = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return auditEntries;
    return auditEntries.filter(
      (a) =>
        a.action.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.actor.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [auditEntries, search]);

  const handleLogout = async () => {
    await logoutDevSession();
    setAuditEntries([]);
    onRefreshAuth();
  };

  const handleRotate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setRotateMsg(null);
    try {
      const res = await rotateDevPasscode(currentPass, newPass);
      if (res.ok) {
        setCurrentPass('');
        setNewPass('');
        setRotateMsg({ kind: 'ok', text: 'Developer passcode rotated successfully (salted scrypt hash updated).' });
        void loadAudit();
      } else {
        setRotateMsg({ kind: 'err', text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level="live-change"
        description="Server-side developer authentication, session controls, safety tier boundaries, and sanitized administrative audit log."
      />

      {/* Server Auth Card */}
      <DevAuthPromptCard authStatus={authStatus} onAuthenticated={onRefreshAuth} />

      {authStatus?.authenticated && (
        <div className="grid gap-4 lg:grid-cols-12 text-xs">
          {/* Session Controls & Passcode Rotation */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
              <div className="flex items-center gap-2 font-bold text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>Active Developer Session & Permissions</span>
              </div>
              <div className="space-y-1 font-mono text-[11px] text-slate-300">
                <div>Actor: <strong className="text-white">{authStatus.actorLabel}</strong></div>
                <div>Auth Mode: <strong className="text-amber-300">{authStatus.authMode}</strong></div>
                <div>Token Storage: <strong className="text-emerald-300">RAM / In-Memory Only</strong></div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Revoke Dev Session</span>
                </button>
                <button
                  type="button"
                  onClick={onLockDeveloperMode}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  <span>Lock & Hide Developer Mode</span>
                </button>
              </div>
            </div>

            {authStatus.authMode === 'claimed_passcode' && (
              <form
                onSubmit={(e) => void handleRotate(e)}
                className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2.5"
              >
                <div className="flex items-center gap-2 font-bold text-white">
                  <KeyRound className="h-4 w-4 text-amber-300" />
                  <span>Rotate Claimed Developer Passcode</span>
                </div>
                <input
                  type="password"
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  placeholder="Current passcode"
                  required
                  className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                />
                <input
                  type="password"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="New passcode (min 8 chars)"
                  minLength={8}
                  required
                  className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                />
                {rotateMsg && (
                  <div className={rotateMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}>
                    {rotateMsg.text}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[36px] rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  Update Passcode
                </button>
              </form>
            )}
          </div>

          {/* Persistent Server Audit Log */}
          <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
              <span className="font-bold text-white">
                Server Administrative Audit Log ({filteredAudit.length})
              </span>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter audit log..."
                    className="rounded-lg border border-white/15 bg-[#0b0d1f] py-1.5 pl-8 pr-3 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadAudit()}
                  className="rounded border border-white/15 p-1.5 text-slate-300 hover:bg-white/10"
                  aria-label="Refresh audit log"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-white/5">
              {filteredAudit.length === 0 ? (
                <div className="p-6 text-center text-slate-400">No audit entries matching filter.</div>
              ) : (
                filteredAudit.map((entry) => (
                  <div key={entry.id} className="px-4 py-2.5 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-amber-300">
                        {entry.action}{' '}
                        <span className={entry.success ? 'text-emerald-400' : 'text-rose-400'}>
                          ({entry.success ? 'OK' : 'DENIED'})
                        </span>
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {new Date(entry.timestamp).toLocaleString()} · {entry.actor}
                      </span>
                    </div>
                    <div className="text-slate-300">{entry.summary}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
