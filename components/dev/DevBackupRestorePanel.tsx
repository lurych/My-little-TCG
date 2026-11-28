import React, { useEffect, useState } from 'react';
import { Archive, CheckCircle2, History, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import { cardDB } from '../../data/cards/cardDatabase';
import { abilityRegistry } from '../../engine/abilityRegistry';
import {
  createManualDevBackup,
  executeBackupRestore,
  fetchDevBackups,
  previewBackupRestore,
} from '../../dev/devApiClient';
import type {
  DevAuthStatus,
  DevBackupRecord,
  DevBackupScope,
  DevCardOverride,
  DevContentOverrides,
  DevRestorePreview,
} from '../../types/devCentre';
import { DevConfirmDialog, DevSafetyBanner } from './DevAuthGate';
import { DevCardLibraryPreservationPanel } from './DevCardLibraryPreservationPanel';

interface DevBackupRestorePanelProps {
  authStatus: DevAuthStatus | null;
  onAfterRestore: (cardOverrides: Record<string, DevCardOverride>, contentOverrides: DevContentOverrides) => void;
}

const SCOPE_LABELS: Record<DevBackupScope, string> = {
  card_overrides: 'Card Metadata & Ability Overrides',
  content_overrides: 'Cosmetic & Quest Config Overrides',
  import_history: 'Central Import History',
  full_dev_config: 'Full Developer Config (Excludes Player Saves)',
  accounts_snapshot: 'Player Accounts Snapshot (Disaster Recovery)',
};

export const DevBackupRestorePanel: React.FC<DevBackupRestorePanelProps> = ({
  authStatus,
  onAfterRestore,
}) => {
  const [backups, setBackups] = useState<DevBackupRecord[]>([]);
  const [scope, setScope] = useState<DevBackupScope>('full_dev_config');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [restorePreview, setRestorePreview] = useState<DevRestorePreview | null>(null);

  const loadBackups = async () => {
    if (!authStatus?.authenticated) return;
    const res = await fetchDevBackups();
    if (res.ok) setBackups(res.data.backups);
  };

  useEffect(() => {
    void loadBackups();
  }, [authStatus?.authenticated]);

  const handleCreateBackup = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await createManualDevBackup(
        scope,
        description.trim() || `Manual ${SCOPE_LABELS[scope]}`
      );
      if (res.ok) {
        setBackups(res.data.backups);
        setDescription('');
        setNotice(`Created verified SHA-256 backup ${res.data.backup.id} (${res.data.backup.byteSize} bytes).`);
      } else {
        setNotice(`Error: ${res.error}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRequestRestore = async (backupId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await previewBackupRestore(backupId);
      if (res.ok) {
        setRestorePreview(res.data.preview);
      } else {
        setNotice(`Error: ${res.error}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setBusy(true);
    try {
      const res = await executeBackupRestore(
        restorePreview.backup.id,
        restorePreview.willAffectPlayerSaves
      );
      if (res.ok) {
        setBackups(res.data.backups);
        cardDB.applyDevOverrides(res.data.cardOverrides);
        abilityRegistry.clearCache();
        onAfterRestore(res.data.cardOverrides, res.data.contentOverrides);
        setNotice(
          `Restored ${res.data.restoredScope} from ${restorePreview.backup.id} (Safety snapshot ${res.data.safetyBackup.id} automatically saved first).`
        );
      } else {
        setNotice(`Restore failed: ${res.error}`);
      }
    } finally {
      setBusy(false);
      setRestorePreview(null);
    }
  };

  return (
    <div className="space-y-4">
      <DevCardLibraryPreservationPanel authStatus={authStatus} />

      <div className="border-t border-white/10 pt-4">
        <DevSafetyBanner
          level="destructive"
          description="Scoped server-side developer config backups with SHA-256 verification and restore impact previews. Restoring card or config backups NEVER erases player progression or saves."
        />
      </div>

      {!authStatus?.authenticated ? (
        <div className="rounded-xl border border-amber-400/35 bg-[#121530] p-6 text-xs text-amber-200">
          Authorize your server Developer Session to create, verify, or restore scoped backups.
        </div>
      ) : (
        <>
          {/* Create Manual Backup */}
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-white">
              <Archive className="h-4 w-4 text-amber-300" />
              <span>Create Manual Scoped Backup</span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-12">
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as DevBackupScope)}
                className="sm:col-span-4 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              >
                {(Object.keys(SCOPE_LABELS) as DevBackupScope[]).map((k) => (
                  <option key={k} value={k}>
                    {SCOPE_LABELS[k]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Backup description (e.g., Before BP04 text review)"
                className="sm:col-span-5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateBackup()}
                className="sm:col-span-3 min-h-[38px] whitespace-nowrap rounded-lg bg-amber-500 px-4 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Create Backup Now
              </button>
            </div>
            {notice && (
              <div className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}
          </div>

          {/* Backup Version History */}
          <div className="rounded-xl border border-white/10 bg-[#121530] overflow-hidden text-xs">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2 font-bold text-white">
                <History className="h-4 w-4 text-sky-300" />
                <span>Backup & Snapshot Version History ({backups.length})</span>
              </div>
              <button
                type="button"
                onClick={() => void loadBackups()}
                className="flex items-center gap-1 text-slate-400 hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {backups.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                No backups recorded yet. Automatic backups are created before every live card/config change, or create one manually above.
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {backups.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-amber-300">{b.scope}</span>
                        <span className="font-semibold text-white">{b.description}</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {b.automatic ? 'AUTO' : 'MANUAL'}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {new Date(b.createdAt).toLocaleString()} · by {b.createdBy} · {b.byteSize} bytes · SHA-256{' '}
                        {b.sha256.slice(0, 12)}…
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRequestRestore(b.id)}
                      className="flex min-h-[34px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Preview & Restore</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {restorePreview && (
        <DevConfirmDialog
          title={`Restore Backup (${restorePreview.backup.scope})`}
          safetyLevel={restorePreview.willAffectPlayerSaves ? 'destructive' : 'live-change'}
          summary={`SHA-256 Integrity: ${restorePreview.integrityValid ? 'VERIFIED' : 'FAILED'}. A safety backup of the current live state will automatically be created before restoring.`}
          details={[...restorePreview.summaryLines, ...restorePreview.warnings]}
          confirmLabel={restorePreview.willAffectPlayerSaves ? 'Restore Player Accounts' : 'Restore Config Backup'}
          requireTypedPhrase={restorePreview.willAffectPlayerSaves ? 'RESTORE ACCOUNTS' : undefined}
          busy={busy}
          onConfirm={() => void handleConfirmRestore()}
          onCancel={() => setRestorePreview(null)}
        />
      )}
    </div>
  );
};
