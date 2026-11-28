import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bug,
  CheckCircle2,
  Megaphone,
  MessageSquareHeart,
  Send,
  Star,
  Wifi,
  X,
} from 'lucide-react';
import { getStoredAuthToken } from '../auth/authClient';
import {
  PLAYTEST_ANNOUNCEMENTS,
  PLAYTEST_BANNER_SUMMARY,
  PLAYTEST_BUILD_DATE,
  PLAYTEST_VERSION,
  type PlaytestAnnouncement,
  type PlaytestConnectionDiagnostics,
  type PlaytestReportCategory,
} from '../data/playtestConfig';
import type { MultiplayerStatus } from '../multiplayer/wsClient';

export type PlaytestModalTab = 'updates' | 'bug' | 'feedback' | 'connection';

interface PlaytestModalProps {
  initialTab?: PlaytestModalTab;
  currentScreen: string;
  mpStatus: MultiplayerStatus;
  mpDetail: string;
  mpRoomCode: string | null;
  mpError: string | null;
  onClose: () => void;
}

const CONNECTION_PRESETS = [
  'Could not connect to lobby',
  'Disconnected during online match',
  'Friend invite link did not join room',
  'Room code not found / expired',
  'Chat or friend presence delayed',
];

function summarizeUserAgent(): string {
  if (typeof navigator === 'undefined') return 'unknown';
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const browser = /CriOS|Chrome/i.test(ua)
    ? 'Chrome'
    : /Safari/i.test(ua)
      ? 'Safari'
      : /Firefox/i.test(ua)
        ? 'Firefox'
        : 'Browser';
  const os = isIOS ? 'iOS' : isAndroid ? 'Android' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'macOS' : 'Linux';
  return `${os} · ${browser}`;
}

export const PlaytestModal: React.FC<PlaytestModalProps> = ({
  initialTab = 'updates',
  currentScreen,
  mpStatus,
  mpDetail,
  mpRoomCode,
  mpError,
  onClose,
}) => {
  const [tab, setTab] = useState<PlaytestModalTab>(initialTab);
  const [announcements, setAnnouncements] = useState<PlaytestAnnouncement[]>(PLAYTEST_ANNOUNCEMENTS);
  const [liveStats, setLiveStats] = useState<{ onlinePlayersCount: number; activeRooms: number } | null>(null);

  // Bug / Feedback / Connection form fields
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [steps, setSteps] = useState('');
  const [rating, setRating] = useState<number>(5);
  const [contactNote, setContactNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRefId, setSubmittedRefId] = useState<string | null>(null);

  // Live /api/health reachability check for Connection Issues tab
  const [pingResult, setPingResult] = useState<{
    checked: boolean;
    ok: boolean;
    latencyMs: number | null;
    note: string;
  }>({ checked: false, ok: true, latencyMs: null, note: 'Not checked yet' });
  const [pinging, setPinging] = useState(false);

  useEffect(() => {
    setTab(initialTab);
    setSubmittedRefId(null);
    setSubmitError(null);
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    fetch('/api/playtest/info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.announcements) && data.announcements.length > 0) {
          setAnnouncements(data.announcements);
        }
        if (typeof data.onlinePlayersCount === 'number' && typeof data.activeRooms === 'number') {
          setLiveStats({
            onlinePlayersCount: data.onlinePlayersCount,
            activeRooms: data.activeRooms,
          });
        }
      })
      .catch(() => {
        // Offline / fallback to bundled config announcements
      });
    return () => {
      active = false;
    };
  }, []);

  const runServerHealthPing = async () => {
    setPinging(true);
    const start = performance.now();
    try {
      const resp = await fetch('/api/health', { cache: 'no-store' });
      const latencyMs = Math.round(performance.now() - start);
      if (!resp.ok) {
        setPingResult({
          checked: true,
          ok: false,
          latencyMs,
          note: `Server returned HTTP ${resp.status}`,
        });
      } else {
        setPingResult({
          checked: true,
          ok: true,
          latencyMs,
          note: `Server reachable (${latencyMs} ms)`,
        });
      }
    } catch {
      setPingResult({
        checked: true,
        ok: false,
        latencyMs: null,
        note: 'Unable to reach game server (offline or blocked)',
      });
    } finally {
      setPinging(false);
    }
  };

  useEffect(() => {
    if (tab === 'connection' && !pingResult.checked && !pinging) {
      void runServerHealthPing();
    }
  }, [tab, pingResult.checked, pinging]);

  const buildDiagnostics = (): PlaytestConnectionDiagnostics => ({
    playtestVersion: PLAYTEST_VERSION,
    currentScreen,
    wsStatus: mpStatus,
    wsDetail: mpError ? `${mpDetail || mpStatus} · ${mpError}`.slice(0, 120) : mpDetail || undefined,
    roomCode: mpRoomCode,
    navigatorOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    viewport:
      typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : undefined,
    userAgentShort: summarizeUserAgent(),
    serverHealthOk: pingResult.checked ? pingResult.ok : null,
    serverHealthLatencyMs: pingResult.latencyMs,
    clientTimestamp: Date.now(),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmittedRefId(null);

    const category: PlaytestReportCategory =
      tab === 'bug' ? 'bug' : tab === 'connection' ? 'multiplayer_connection' : 'feedback';

    if (title.trim().length < 4) {
      setSubmitError('Please write a short summary (at least 4 characters).');
      return;
    }
    if (details.trim().length < 10) {
      setSubmitError('Please add a few details (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      const token = getStoredAuthToken();
      if (token) headers.Authorization = `Bearer ${token}`;

      const resp = await fetch('/api/playtest/report', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          category,
          title: title.trim(),
          details: details.trim(),
          stepsToReproduce: tab === 'bug' ? steps.trim() : undefined,
          rating: tab === 'feedback' ? rating : undefined,
          contactNote: contactNote.trim() || undefined,
          diagnostics: buildDiagnostics(),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; reportId?: string; error?: string };
      if (!resp.ok || !data.ok) {
        setSubmitError(data.error || `Submission failed (HTTP ${resp.status}).`);
        return;
      }

      setSubmittedRefId(data.reportId || 'Submitted');
      setTitle('');
      setDetails('');
      setSteps('');
    } catch {
      setSubmitError('Could not reach the playtest server. Check your internet connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const switchTab = (next: PlaytestModalTab) => {
    setTab(next);
    setSubmitError(null);
    setSubmittedRefId(null);
    if (next === 'connection' && !title.trim() && mpError) {
      setTitle('Multiplayer connection problem');
      setDetails(`Encountered error: ${mpError}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Playtest Hub and Issue Reporter"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-amber-300/30 bg-[#14112e] text-slate-100 shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="font-mono-num text-[11px] font-semibold text-amber-300">
              {PLAYTEST_VERSION} · Build {PLAYTEST_BUILD_DATE}
            </div>
            <h2 className="mt-0.5 font-display text-xl font-bold text-white">
              Public Playtest Hub
            </h2>
            <p className="mt-0.5 text-xs text-slate-300">
              {PLAYTEST_BANNER_SUMMARY}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Playtest Hub"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-white/10 bg-[#0f0d24] px-4 py-2.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => switchTab('updates')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition ${
              tab === 'updates' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Megaphone className="h-3.5 w-3.5 shrink-0" />
            <span>Updates</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('bug')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition ${
              tab === 'bug' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Bug className="h-3.5 w-3.5 shrink-0" />
            <span>Report Bug</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('feedback')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition ${
              tab === 'feedback' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <MessageSquareHeart className="h-3.5 w-3.5 shrink-0" />
            <span>Feedback</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('connection')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition ${
              tab === 'connection' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Wifi className="h-3.5 w-3.5 shrink-0" />
            <span>Connection</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'updates' && (
            <div className="space-y-4">
              {liveStats && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/75 px-3.5 py-2.5 text-xs text-slate-300">
                  <span>
                    Current Build: <strong className="text-white">{PLAYTEST_VERSION}</strong>
                  </span>
                  <span className="font-mono-num text-amber-300">
                    Online Players: {liveStats.onlinePlayersCount} · Active Rooms: {liveStats.activeRooms}
                  </span>
                </div>
              )}

              <div className="space-y-3">
                {announcements.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-white/10 bg-slate-950/70 p-4 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">{item.title}</h3>
                      <span className="font-mono-num text-[11px] text-amber-300">
                        {item.category} · {item.date}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">{item.body}</p>
                  </article>
                ))}
              </div>

              <div className="grid gap-2 pt-1 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => switchTab('bug')}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <Bug className="h-3.5 w-3.5 text-rose-300" />
                  <span>Report a Bug</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('feedback')}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <MessageSquareHeart className="h-3.5 w-3.5 text-sky-300" />
                  <span>Send Feedback</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('connection')}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <Wifi className="h-3.5 w-3.5 text-emerald-300" />
                  <span>Connection Issue</span>
                </button>
              </div>
            </div>
          )}

          {tab !== 'updates' && (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              {submittedRefId && (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/45 bg-emerald-950/45 p-3.5 text-xs text-emerald-100">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                  <div>
                    <div className="font-bold text-white">Thank you for testing Legends of Equestria!</div>
                    <div className="mt-0.5 text-emerald-200/90">
                      Your report was saved cleanly. Reference: <span className="font-mono-num font-semibold">{submittedRefId}</span>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'connection' && (
                <div className="rounded-xl border border-sky-400/25 bg-slate-950/80 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
                      <Activity className="h-4 w-4 text-sky-400" />
                      <span>Multiplayer Connection Diagnostics</span>
                    </div>
                    <button
                      type="button"
                      disabled={pinging}
                      onClick={() => void runServerHealthPing()}
                      className="min-h-[34px] rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                    >
                      {pinging ? 'Testing...' : 'Test Server Connection'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 font-mono-num text-[11px] text-slate-300 sm:grid-cols-3">
                    <div>
                      <span className="text-slate-500">Socket:</span>{' '}
                      <strong className="text-amber-300">{mpStatus}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Room:</span>{' '}
                      <strong className="text-white">{mpRoomCode || 'None'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Device:</span>{' '}
                      <strong className="text-white">{summarizeUserAgent()}</strong>
                    </div>
                  </div>
                  <div className={`text-[11px] font-medium ${pingResult.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {pingResult.note}
                    {mpError ? ` · Last error: ${mpError}` : ''}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {CONNECTION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTitle(preset)}
                        className="min-h-[32px] rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] text-slate-200 hover:border-amber-400/40 hover:text-white"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'feedback' && (
                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-200">
                    How is the playtest feeling so far?
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRating(n)}
                        aria-label={`Rate ${n} out of 5`}
                        className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition ${
                          n <= rating
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : 'border-white/15 bg-slate-950/70 text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        <Star className={`h-4 w-4 ${n <= rating ? 'fill-amber-400' : ''}`} />
                      </button>
                    ))}
                    <span className="ml-2 font-mono-num text-xs text-slate-300">{rating}/5</span>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200" htmlFor="playtest-title">
                  {tab === 'bug'
                    ? 'Bug Summary'
                    : tab === 'connection'
                      ? 'Connection Issue Summary'
                      : 'Feedback Topic'}
                </label>
                <input
                  id="playtest-title"
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    tab === 'bug'
                      ? 'e.g. Card tooltip overlaps hand on iPhone Safari'
                      : tab === 'connection'
                        ? 'e.g. Disconnected when opponent opened match chat'
                        : 'e.g. Suggestions for deck builder or battle pacing'
                  }
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200" htmlFor="playtest-details">
                  Details
                </label>
                <textarea
                  id="playtest-details"
                  rows={4}
                  maxLength={2000}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder={
                    tab === 'bug'
                      ? 'Describe what happened versus what you expected...'
                      : tab === 'connection'
                        ? 'Describe when the connection failed (creating room, joining invite link, mid-match, Wi-Fi vs cellular)...'
                        : 'Tell us what you enjoyed, what felt confusing, or what you would improve...'
                  }
                  className="w-full rounded-xl border border-white/15 bg-slate-950 p-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              {tab === 'bug' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-200" htmlFor="playtest-steps">
                    Steps to Reproduce (optional)
                  </label>
                  <textarea
                    id="playtest-steps"
                    rows={2}
                    maxLength={1000}
                    value={steps}
                    onChange={(e) => setSteps(e.target.value)}
                    placeholder="1. Open Deck Builder -> 2. Select deck..."
                    className="w-full rounded-xl border border-white/15 bg-slate-950 p-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200" htmlFor="playtest-contact">
                  Optional Follow-up Handle (Discord / Username, if desired)
                </label>
                <input
                  id="playtest-contact"
                  type="text"
                  maxLength={120}
                  value={contactNote}
                  onChange={(e) => setContactNote(e.target.value)}
                  placeholder="Optional — leave blank to submit anonymously"
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <p className="text-[11px] text-slate-400">
                Includes build version ({PLAYTEST_VERSION}), active screen ({currentScreen}), and browser type. Passwords, emails, and session tokens are never included.
              </p>

              {submitError && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>
                  {submitting
                    ? 'Submitting...'
                    : tab === 'bug'
                      ? 'Submit Bug Report'
                      : tab === 'connection'
                        ? 'Send Connection Report'
                        : 'Send Playtest Feedback'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
