import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  ShieldAlert,
  StepForward,
  Trash2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { STARTER_DECK_SPECS } from '../../data/cards/starterDecks';
import {
  createDevSandbox,
  deleteDevSandbox,
  inspectDevSandbox,
  listDevSandboxes,
  stepDevSandbox,
} from '../../dev/devApiClient';
import type {
  DevAuthStatus,
  DevSandboxInspection,
  DevSandboxRoomSummary,
} from '../../types/devCentre';
import { DevSafetyBanner } from './DevAuthGate';

interface DevMultiplayerTestPanelProps {
  authStatus: DevAuthStatus | null;
}

export const DevMultiplayerTestPanel: React.FC<DevMultiplayerTestPanelProps> = ({ authStatus }) => {
  const [sandboxes, setSandboxes] = useState<DevSandboxRoomSummary[]>([]);
  const [active, setActive] = useState<DevSandboxInspection | null>(null);
  const [p0Name, setP0Name] = useState('DevTest_Twilight');
  const [p1Name, setP1Name] = useState('DevTest_Rainbow');
  const [deck0, setDeck0] = useState(STARTER_DECK_SPECS[0]?.id ?? 'mane6');
  const [deck1, setDeck1] = useState(STARTER_DECK_SPECS[1]?.id ?? STARTER_DECK_SPECS[0]?.id ?? 'mane6');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshList = async () => {
    if (!authStatus?.authenticated) return;
    const res = await listDevSandboxes();
    if (res.ok) {
      setSandboxes(res.data.sandboxes);
    }
  };

  useEffect(() => {
    void refreshList();
  }, [authStatus?.authenticated]);

  const handleCreate = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await createDevSandbox({
        player0Name: p0Name,
        player1Name: p1Name,
        deck0TemplateId: deck0,
        deck1TemplateId: deck1,
      });
      if (res.ok) {
        setSandboxes(res.data.sandboxes);
        setActive(res.data.inspection);
        setNotice(`Created isolated multiplayer sandbox ${res.data.inspection.summary.sandboxId}.`);
      } else {
        setNotice(`Error: ${res.error}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelect = async (sandboxId: string) => {
    const res = await inspectDevSandbox(sandboxId);
    if (res.ok) setActive(res.data.inspection);
  };

  const handleStep = async (
    seatIndex: 0 | 1,
    mode: 'auto_legal' | 'invalid_probe' | 'simultaneous_race' | 'disconnect' | 'reconnect'
  ) => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await stepDevSandbox(active.summary.sandboxId, { seatIndex, mode });
      if (res.ok) {
        setActive(res.data.inspection);
        setNotice(res.data.outcome);
        void refreshList();
      } else {
        setNotice(`Error: ${res.error}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (sandboxId: string) => {
    setBusy(true);
    try {
      const res = await deleteDevSandbox(sandboxId);
      if (res.ok) {
        setSandboxes(res.data.sandboxes);
        if (active?.summary.sandboxId === sandboxId) setActive(null);
        setNotice(`Deleted sandbox room ${sandboxId}.`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level="isolated-test"
        description="Server-side isolated Multiplayer Sandbox (DEVTEST-* rooms). Completely separated from live player rooms, queues, chat, and ELO ratings. Zero player PII exposed."
      />

      {!authStatus?.authenticated ? (
        <div className="rounded-xl border border-amber-400/35 bg-[#121530] p-6 text-xs text-amber-200">
          Authorize your Developer Session in the top bar or Settings tab to spin up isolated server-side multiplayer test rooms and inspect authoritative vs redacted client state sync.
        </div>
      ) : (
        <>
          {/* Create Sandbox Bar */}
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-white">Launch Isolated 2-Player Server Test Room</span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                Active Live Player Rooms: {authStatus.liveStats.activeRooms} (untouched) · Sandbox Rooms: {sandboxes.length}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-5">
              <input
                type="text"
                value={p0Name}
                onChange={(e) => setP0Name(e.target.value)}
                placeholder="Test Player 1"
                className="rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <select
                value={deck0}
                onChange={(e) => setDeck0(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-2 text-white"
              >
                {STARTER_DECK_SPECS.map((s) => (
                  <option key={s.id} value={s.id}>
                    P1: {s.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={p1Name}
                onChange={(e) => setP1Name(e.target.value)}
                placeholder="Test Player 2"
                className="rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <select
                value={deck1}
                onChange={(e) => setDeck1(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-2 text-white"
              >
                {STARTER_DECK_SPECS.map((s) => (
                  <option key={s.id} value={s.id}>
                    P2: {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreate()}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                <span>Create Sandbox</span>
              </button>
            </div>
            {notice && <div className="font-mono text-[11px] text-emerald-300">{notice}</div>}
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Active Sandbox List */}
            <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5 text-xs font-bold text-white">
                <span>Sandbox Rooms ({sandboxes.length})</span>
                <button
                  type="button"
                  onClick={() => void refreshList()}
                  className="text-slate-400 hover:text-white"
                  aria-label="Refresh sandbox list"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
              {sandboxes.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No active sandbox rooms. Click Create Sandbox above to test multiplayer sync, reconnects, and invalid-action rejection.
                </div>
              ) : (
                <div className="divide-y divide-white/5">
                  {sandboxes.map((sb) => (
                    <div
                      key={sb.sandboxId}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                        active?.summary.sandboxId === sb.sandboxId ? 'bg-amber-500/15 border-l-2 border-amber-400' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleSelect(sb.sandboxId)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="font-mono font-bold text-amber-300">{sb.sandboxId}</div>
                        <div className="truncate text-white">
                          {sb.player0Name} vs {sb.player1Name}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                          Turn {sb.turnNumber} · {sb.phase} · {sb.actionCount} actions
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(sb.sandboxId)}
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                        aria-label={`Delete ${sb.sandboxId}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Sandbox Controls & Side-by-Side Sync Inspector */}
            <div className="lg:col-span-8 space-y-4">
              {active ? (
                <>
                  <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                      <div>
                        <span className="font-mono font-bold text-amber-300">{active.summary.sandboxId}</span> · Turn{' '}
                        <strong className="font-mono text-white">{active.summary.turnNumber}</strong> ·{' '}
                        <strong className="font-mono text-sky-300">{active.summary.phase}</strong>
                      </div>
                      <span
                        className={`flex items-center gap-1 font-mono text-[11px] font-bold ${
                          active.syncIntegrity.ok ? 'text-emerald-300' : 'text-rose-400'
                        }`}
                      >
                        {active.syncIntegrity.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                        <span>{active.syncIntegrity.ok ? 'SYNC & PRIVACY INTEGRITY OK' : 'DESYNC DETECTED'}</span>
                      </span>
                    </div>

                    {/* Action Simulators for Both Seats */}
                    <div className="grid gap-2 sm:grid-cols-2">
                      {([0, 1] as const).map((seatIdx) => {
                        const connected = seatIdx === 0 ? active.summary.player0Connected : active.summary.player1Connected;
                        const name = seatIdx === 0 ? active.summary.player0Name : active.summary.player1Name;
                        const legalCount = seatIdx === 0 ? active.seat0LegalCount : active.seat1LegalCount;
                        return (
                          <div key={seatIdx} className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-white">
                                Seat {seatIdx + 1}: {name}
                              </span>
                              <span className={`font-mono text-[10px] ${connected ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {connected ? 'ONLINE' : 'DISCONNECTED'} · {legalCount} legal
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStep(seatIdx, 'auto_legal')}
                                className="flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                              >
                                <StepForward className="h-3 w-3" />
                                <span>Play Legal Action</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStep(seatIdx, 'invalid_probe')}
                                className="flex items-center gap-1 rounded border border-rose-400/35 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
                              >
                                <ShieldAlert className="h-3 w-3" />
                                <span>Test Invalid Move</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStep(seatIdx, connected ? 'disconnect' : 'reconnect')}
                                className="flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                              >
                                {connected ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3 text-emerald-300" />}
                                <span>{connected ? 'Drop Socket' : 'Reconnect & Sync'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStep(active.summary.activePlayerIndex, 'simultaneous_race')}
                        className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>Test Simultaneous Dual-Seat Action Race</span>
                      </button>
                    </div>

                    {/* Side-by-side Sync Integrity Checks */}
                    <div className="divide-y divide-white/5 rounded-lg border border-white/10 bg-[#0b0d1f]">
                      {active.syncIntegrity.checks.map((chk, idx) => (
                        <div key={idx} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]">
                          <span className={chk.passed ? 'text-emerald-300' : 'text-rose-400'}>
                            {chk.passed ? 'PASS' : 'FAIL'} · {chk.label}
                          </span>
                          <span className="font-mono text-slate-400">{chk.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Multiplayer Sandbox Event Log */}
                  <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2 text-xs">
                    <div className="font-mono text-[10px] font-bold uppercase text-slate-400">
                      Authoritative Multiplayer Event Log ({active.eventLog.length})
                    </div>
                    <div className="max-h-56 overflow-y-auto space-y-1 font-mono text-[11px]">
                      {active.eventLog.map((ev) => (
                        <div key={ev.id} className="text-slate-300">
                          <span className="text-slate-500">{new Date(ev.timestamp).toLocaleTimeString()}</span>{' '}
                          <span
                            className={
                              ev.kind === 'rejected'
                                ? 'text-rose-400'
                                : ev.kind === 'sync'
                                  ? 'text-emerald-300'
                                  : 'text-amber-300'
                            }
                          >
                            [{ev.kind.toUpperCase()}]
                          </span>{' '}
                          {ev.message}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#121530] p-8 text-center text-xs text-slate-400">
                  Select or create a sandbox room to inspect side-by-side server vs redacted client state and run sync/disconnect tests.
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
