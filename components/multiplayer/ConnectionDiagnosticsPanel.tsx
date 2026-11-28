import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  KeyRound,
  Link2,
  RefreshCw,
  Server,
  ShieldCheck,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { fetchServerMultiplayerDiagnostics } from '../../multiplayer/multiplayerApiClient';
import type {
  ConnectionDiagnosticsSnapshot,
  CustomRoomSummary,
  ServerMultiplayerDiagnostics,
} from '../../types/multiplayerHub';
import { resolveShareOrigin } from '../../utils/shareLinks';

interface ConnectionDiagnosticsPanelProps {
  diagnostics: ConnectionDiagnosticsSnapshot;
  activeRoom?: CustomRoomSummary | null;
  currentUserDisplayName?: string | null;
  onRetryReconnect: () => void;
}

const STATE_META: Record<
  ConnectionDiagnosticsSnapshot['wsState'],
  { label: string; dotClass: string; badgeClass: string }
> = {
  connected: {
    label: 'Connected',
    dotClass: 'bg-emerald-400',
    badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  },
  connecting: {
    label: 'Connecting',
    dotClass: 'bg-sky-400 animate-pulse',
    badgeClass: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
  },
  reconnecting: {
    label: 'Reconnecting',
    dotClass: 'bg-amber-400 animate-pulse',
    badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  },
  disconnected: {
    label: 'Disconnected',
    dotClass: 'bg-slate-400',
    badgeClass: 'border-white/15 bg-white/5 text-slate-300',
  },
  server_unavailable: {
    label: 'Server Unavailable',
    dotClass: 'bg-rose-500',
    badgeClass: 'border-rose-400/45 bg-rose-500/15 text-rose-200',
  },
};

type CheckTone = 'ok' | 'warn' | 'error' | 'neutral';

function toneClasses(tone: CheckTone): string {
  switch (tone) {
    case 'ok':
      return 'text-emerald-300';
    case 'warn':
      return 'text-amber-300';
    case 'error':
      return 'text-rose-300';
    default:
      return 'text-slate-300';
  }
}

export const ConnectionDiagnosticsPanel: React.FC<ConnectionDiagnosticsPanelProps> = ({
  diagnostics,
  activeRoom,
  currentUserDisplayName,
  onRetryReconnect,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [serverProbe, setServerProbe] = useState<ServerMultiplayerDiagnostics | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);

  const originInfo = useMemo(() => resolveShareOrigin(), []);

  const runLiveProbe = useCallback(async () => {
    setProbing(true);
    const res = await fetchServerMultiplayerDiagnostics();
    if (res.ok) {
      setServerProbe(res.data);
      setProbeError(null);
    } else {
      setServerProbe(null);
      setProbeError(res.error);
    }
    setProbing(false);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    void runLiveProbe();
  }, [expanded, runLiveProbe]);

  const meta = STATE_META[diagnostics.wsState] ?? STATE_META.disconnected;
  const wsOpen = diagnostics.websocketReady ?? diagnostics.wsState === 'connected';

  const heartbeatLabel = diagnostics.lastHeartbeatAt
    ? `${Math.max(0, Math.round((Date.now() - diagnostics.lastHeartbeatAt) / 1000))}s ago`
    : 'No heartbeat yet';

  const lastSyncLabel = diagnostics.lastSyncAt
    ? `${Math.max(0, Math.round((Date.now() - diagnostics.lastSyncAt) / 1000))}s ago`
    : 'Not synced yet';

  // 1. Backend connection
  const backendTone: CheckTone = serverProbe?.ok ? 'ok' : probeError ? 'error' : 'neutral';
  const backendText = serverProbe?.ok
    ? `Online (${serverProbe.activeRooms} room${serverProbe.activeRooms === 1 ? '' : 's'})`
    : probeError
      ? 'Unreachable'
      : probing
        ? 'Checking...'
        : 'Not checked';

  // 2. Authentication
  const authOk = Boolean(serverProbe?.auth.authenticated);
  const authTone: CheckTone = serverProbe ? (authOk ? 'ok' : 'warn') : currentUserDisplayName ? 'neutral' : 'warn';
  const authText = serverProbe
    ? authOk
      ? `Verified (${serverProbe.auth.displayName ?? currentUserDisplayName ?? 'Account'})`
      : 'Guest session (no login)'
    : currentUserDisplayName
      ? `Account (${currentUserDisplayName})`
      : 'Guest session';

  // 3. Room creation
  const roomCreateTone: CheckTone =
    diagnostics.roomCreateStatus === 'ok'
      ? 'ok'
      : diagnostics.roomCreateStatus === 'error'
        ? 'error'
        : 'neutral';
  const roomCreateText =
    diagnostics.roomCreateDetail ??
    (diagnostics.roomCreateStatus === 'ok'
      ? 'Verified'
      : diagnostics.roomCreateStatus === 'error'
        ? 'Failed'
        : 'Standby (not tested yet)');

  // 4. Invitation link generation
  const hasInviteToken = Boolean(activeRoom?.inviteToken || diagnostics.activeInviteTokenPresent);
  const inviteTone: CheckTone = originInfo.isLocalhost
    ? 'warn'
    : originInfo.isPrivateDevPreview
      ? 'warn'
      : hasInviteToken
        ? 'ok'
        : 'neutral';
  const inviteText = originInfo.isLocalhost
    ? 'Localhost only (not reachable externally)'
    : originInfo.isPrivateDevPreview
      ? 'Private preview URL — use Shared App URL for friends'
      : hasInviteToken
        ? 'Signed /multiplayer/join link active'
        : 'Public domain ready (create room for token)';

  // 5. Room joining
  const roomJoinTone: CheckTone =
    diagnostics.roomJoinStatus === 'ok'
      ? 'ok'
      : diagnostics.roomJoinStatus === 'error'
        ? 'error'
        : 'neutral';
  const roomJoinText =
    diagnostics.roomJoinDetail ??
    (diagnostics.roomJoinStatus === 'ok'
      ? 'Joined successfully'
      : diagnostics.roomJoinStatus === 'error'
        ? 'Join failed'
        : 'Standby');

  // 6. Real-time synchronization
  const syncTone: CheckTone =
    wsOpen && diagnostics.syncStatus === 'synced'
      ? 'ok'
      : wsOpen
        ? 'neutral'
        : diagnostics.wsState === 'reconnecting'
          ? 'warn'
          : 'error';
  const syncText = wsOpen
    ? `${diagnostics.syncStatus === 'synced' ? 'Live Sync' : 'Socket Open'} · ${
        diagnostics.latencyMs !== null ? `${diagnostics.latencyMs}ms` : '—'
      } · ${lastSyncLabel}`
    : `${meta.label} (${heartbeatLabel})`;

  // 7. Match state persistence
  const persistOk = Boolean(serverProbe?.persistence.writable);
  const persistTone: CheckTone = serverProbe
    ? persistOk && !serverProbe.persistence.lastError
      ? 'ok'
      : 'error'
    : 'neutral';
  const persistText = serverProbe
    ? persistOk
      ? serverProbe.persistence.lastSavedAt
        ? `Disk verified · saved ${Math.max(0, Math.round((Date.now() - serverProbe.persistence.lastSavedAt) / 1000))}s ago`
        : 'Disk store writable'
      : `Error: ${serverProbe.persistence.lastError ?? 'Not writable'}`
    : 'Awaiting live check';

  // 8. Reconnection
  const reconnectTone: CheckTone =
    diagnostics.reconnectStatus === 'ok'
      ? 'ok'
      : diagnostics.reconnectStatus === 'reconnecting'
        ? 'warn'
        : diagnostics.reconnectStatus === 'error'
          ? 'error'
          : diagnostics.hasRecoveryToken
            ? 'ok'
            : 'neutral';
  const reconnectText =
    diagnostics.reconnectDetail ??
    (diagnostics.hasRecoveryToken
      ? `Recovery token saved (${diagnostics.reconnectAttempts} retries)`
      : 'No active room recovery needed');

  // 9. Security validation
  const secAllOn = Boolean(
    serverProbe?.security.inviteTokenEnforcement &&
      serverProbe?.security.serverAuthoritativeEngine &&
      serverProbe?.security.privateZoneRedaction &&
      serverProbe?.security.duplicateSeatGuard
  );
  const secTone: CheckTone = serverProbe ? (secAllOn ? 'ok' : 'warn') : 'neutral';
  const secText = serverProbe
    ? secAllOn
      ? 'Invite tokens, authoritative engine & redaction active'
      : 'Partial security checks'
    : 'Awaiting live check';

  return (
    <div className="rounded-2xl border border-white/10 bg-[#171436] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-bold ${meta.badgeClass}`}>
            <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
            <span>{meta.label}</span>
          </span>
          {diagnostics.latencyMs !== null && (
            <span className="font-mono-num text-[11px] text-slate-300">{diagnostics.latencyMs} ms</span>
          )}
          {diagnostics.activeRoomCode && (
            <span className="rounded-md border border-white/10 bg-slate-950/70 px-2 py-0.5 font-mono-num text-[11px] text-amber-200">
              {diagnostics.isSpectating ? 'Spectating' : 'Room'} {diagnostics.activeRoomCode}
            </span>
          )}
          {diagnostics.queuedMode && (
            <span className="rounded-md border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold capitalize text-sky-200">
              {diagnostics.queuedMode} Queue
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {(diagnostics.wsState === 'disconnected' ||
            diagnostics.wsState === 'reconnecting' ||
            diagnostics.wsState === 'server_unavailable') && (
            <button
              type="button"
              onClick={onRetryReconnect}
              className="flex min-h-[36px] items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reconnect</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
          >
            <Activity className="h-3.5 w-3.5 text-sky-400" />
            <span>Multiplayer Diagnostics</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-white/10 bg-slate-950/70 p-3.5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-slate-300">
              Live verified multiplayer status — checks report real backend &amp; socket state only.
            </div>
            <button
              type="button"
              disabled={probing}
              onClick={() => void runLiveProbe()}
              className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
              <span>{probing ? 'Probing...' : 'Run Live Check'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <Server className="h-3 w-3 text-sky-300" />
                <span>1. Backend Connection</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(backendTone)}`}>{backendText}</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <UserCheck className="h-3 w-3 text-amber-300" />
                <span>2. Authentication</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(authTone)}`}>{authText}</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <CheckCircle2 className="h-3 w-3 text-emerald-300" />
                <span>3. Room Creation</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(roomCreateTone)}`}>{roomCreateText}</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <Link2 className="h-3 w-3 text-emerald-300" />
                <span>4. Invitation Link</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(inviteTone)}`}>{inviteText}</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <KeyRound className="h-3 w-3 text-sky-300" />
                <span>5. Room Joining</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(roomJoinTone)}`}>{roomJoinText}</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {wsOpen ? <Wifi className="h-3 w-3 text-emerald-300" /> : <WifiOff className="h-3 w-3 text-rose-300" />}
                <span>6. Real-Time Sync</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(syncTone)}`}>{syncText}</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <Database className="h-3 w-3 text-indigo-300" />
                <span>7. Match Persistence</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(persistTone)}`}>{persistText}</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <RefreshCw className="h-3 w-3 text-amber-300" />
                <span>8. Reconnection</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(reconnectTone)}`}>{reconnectText}</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#171436]/90 p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <ShieldCheck className="h-3 w-3 text-emerald-300" />
                <span>9. Security Validation</span>
              </div>
              <div className={`mt-1 font-bold ${toneClasses(secTone)}`}>{secText}</div>
            </div>
          </div>

          {probeError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-400/35 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>Backend diagnostic probe error: {probeError}</span>
            </div>
          )}

          {diagnostics.detail && (
            <div className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300">
              Live Status Note: {diagnostics.detail}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
