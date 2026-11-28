import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  Link2,
  Lock,
  MessageSquare,
  Share2,
  Sparkles,
  Swords,
  UserPlus,
  X,
} from 'lucide-react';
import {
  buildGameInviteUrl,
  buildRoomInviteUrl,
  buildShareMessage,
  buildSpectateMatchUrl,
  copyTextToClipboard,
  resolveShareOrigin,
  shareViaNativeOrClipboard,
} from '../utils/shareLinks';

export type ShareModalTab = 'game' | 'room' | 'spectate';

interface ShareGameModalProps {
  isOpen: boolean;
  initialTab?: ShareModalTab;
  playerName: string;
  authUserId?: string | null;
  activeRoomCode?: string | null;
  activeRoomInviteToken?: string | null;
  activeRoomHasPassword?: boolean;
  spectateRoomCode?: string | null;
  canCreateInstantRoom?: boolean;
  creatingRoom?: boolean;
  onCreateInstantRoom?: () => void;
  onClose: () => void;
}

export const ShareGameModal: React.FC<ShareGameModalProps> = ({
  isOpen,
  initialTab = 'game',
  playerName,
  authUserId,
  activeRoomCode,
  activeRoomInviteToken,
  activeRoomHasPassword = false,
  spectateRoomCode,
  canCreateInstantRoom = false,
  creatingRoom = false,
  onCreateInstantRoom,
  onClose,
}) => {
  const [tab, setTab] = useState<ShareModalTab>(initialTab);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const originInfo = useMemo(() => resolveShareOrigin(), []);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setCopiedKey(null);
    setShareFeedback(null);
  }, [isOpen, initialTab]);

  // If user just created a room while on the room tab, clear transient feedback
  useEffect(() => {
    if (activeRoomCode && tab === 'room') {
      setShareFeedback(null);
    }
  }, [activeRoomCode, tab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const gameInviteUrl = buildGameInviteUrl({
    fromName: playerName,
    friendUserId: authUserId ?? null,
    usePublicOrigin: true,
  });

  // For live rooms / spectating: when already on the public Shared App URL or custom domain,
  // currentOrigin === publicOrigin. Use signed /multiplayer/join/ROOM_ID?invite=TOKEN whenever an invite token is active.
  const roomInviteUrl = activeRoomCode
    ? buildRoomInviteUrl(activeRoomCode, {
        fromName: playerName,
        inviteToken: activeRoomInviteToken ?? undefined,
        usePublicOrigin: !originInfo.isPrivateDevPreview,
      })
    : null;

  const spectateUrl = spectateRoomCode
    ? buildSpectateMatchUrl(spectateRoomCode, {
        fromName: playerName,
        usePublicOrigin: !originInfo.isPrivateDevPreview,
      })
    : null;

  const activeUrl =
    tab === 'room' && roomInviteUrl
      ? roomInviteUrl
      : tab === 'spectate' && spectateUrl
        ? spectateUrl
        : gameInviteUrl;

  const activeMessage = buildShareMessage(
    tab === 'room' && roomInviteUrl ? 'room' : tab === 'spectate' && spectateUrl ? 'spectate' : 'game',
    activeUrl,
    {
      fromName: playerName,
      roomCode: tab === 'room' ? activeRoomCode : tab === 'spectate' ? spectateRoomCode : null,
      hasPassword: tab === 'room' ? activeRoomHasPassword : false,
    }
  );

  const handleCopy = async (key: string, text: string, label: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setShareFeedback(label);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } else {
      setShareFeedback('Could not access clipboard — select and copy the link manually.');
    }
  };

  const handleNativeShare = async () => {
    const title =
      tab === 'room' && activeRoomCode
        ? `Legends of Equestria — Room ${activeRoomCode}`
        : tab === 'spectate' && spectateRoomCode
          ? `Watch Legends of Equestria — Room ${spectateRoomCode}`
          : 'Play Legends of Equestria with Me!';
    const outcome = await shareViaNativeOrClipboard({
      title,
      text: activeMessage,
      url: activeUrl,
    });
    if (outcome === 'shared') {
      setShareFeedback('Shared with your friend!');
    } else if (outcome === 'copied') {
      setCopiedKey('native');
      setShareFeedback('Invite message & link copied to clipboard!');
      window.setTimeout(() => setCopiedKey(null), 2200);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Share Legends of Equestria with a Friend"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-amber-400/35 bg-[#13102b] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#19153a] px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
              <Share2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-white truncate">
                Share with a Friend
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Bring friends straight into Legends of Equestria in one tap.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Share Dialog"
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="border-b border-white/10 bg-slate-950/50 px-5 py-2.5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab('game')}
              className={`flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                tab === 'game'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Share Game Link</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('room')}
              className={`flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                tab === 'room'
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <Swords className="h-3.5 w-3.5" />
              <span>{activeRoomCode ? `Match Room (${activeRoomCode})` : 'Friend Duel Link'}</span>
            </button>
            {spectateRoomCode && (
              <button
                type="button"
                onClick={() => setTab('spectate')}
                className={`flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                  tab === 'spectate'
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Watch Live Match</span>
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5">
          {tab === 'game' && (
            <>
              <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5 text-xs text-amber-100 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-amber-200">
                  <UserPlus className="h-4 w-4 shrink-0" />
                  <span>Direct Friend Invite Link</span>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  Anyone who opens this link lands on a personalized welcome from{' '}
                  <strong className="text-white">{playerName}</strong> and can jump straight in with a free starter deck
                  {authUserId
                    ? ' — plus add you as a friend in one click once signed in.'
                    : ' — no account required to try.'}
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="share-game-url-input" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Your Shareable Game Link
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="share-game-url-input"
                    type="text"
                    readOnly
                    value={gameInviteUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950/90 px-3 font-mono-num text-xs text-amber-200 focus:border-amber-400/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy('game-url', gameInviteUrl, 'Game link copied to clipboard!')}
                    className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    {copiedKey === 'game-url' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedKey === 'game-url' ? 'Copied' : 'Copy Link'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy('game-msg', activeMessage, 'Invite message & link copied — ready to paste!')
                  }
                  className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10"
                >
                  {copiedKey === 'game-msg' ? (
                    <Check className="h-4 w-4 text-emerald-300" />
                  ) : (
                    <MessageSquare className="h-4 w-4 text-sky-300" />
                  )}
                  <span>{copiedKey === 'game-msg' ? 'Message Copied!' : 'Copy Invite Message'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share to App...</span>
                </button>
              </div>

              {!activeRoomCode && canCreateInstantRoom && onCreateInstantRoom && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/25 bg-emerald-950/30 p-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-emerald-200">Want to duel them right now?</div>
                    <div className="text-slate-300">Open a private room and get a direct 1-click match link.</div>
                  </div>
                  <button
                    type="button"
                    disabled={creatingRoom}
                    onClick={() => {
                      setTab('room');
                      onCreateInstantRoom();
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Swords className="h-3.5 w-3.5" />
                    <span>Create Duel Link</span>
                  </button>
                </div>
              )}
            </>
          )}

          {tab === 'room' && (
            <>
              {activeRoomCode && roomInviteUrl ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-4 py-3">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                        Active Room Code
                      </div>
                      <div className="font-mono-num text-2xl font-bold tracking-[0.2em] text-white">
                        {activeRoomCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy('room-code', activeRoomCode, `Room code ${activeRoomCode} copied!`)}
                      className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      {copiedKey === 'room-code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedKey === 'room-code' ? 'Code Copied' : 'Copy Code'}</span>
                    </button>
                  </div>

                  {activeRoomHasPassword && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-100">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                      <span>
                        This room is password-protected. Share the password separately with your friend — for security, passwords are never included in invite links.
                      </span>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label htmlFor="share-room-url-input" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Direct Match Invite Link
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="share-room-url-input"
                        type="text"
                        readOnly
                        value={roomInviteUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950/90 px-3 font-mono-num text-xs text-emerald-200 focus:border-emerald-400/60 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopy('room-url', roomInviteUrl, 'Room invite link copied!')}
                        className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        {copiedKey === 'room-url' ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
                        <span>{copiedKey === 'room-url' ? 'Copied' : 'Copy Link'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy('room-msg', activeMessage, 'Match invite message & link copied!')
                      }
                      className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10"
                    >
                      {copiedKey === 'room-msg' ? (
                        <Check className="h-4 w-4 text-emerald-300" />
                      ) : (
                        <MessageSquare className="h-4 w-4 text-sky-300" />
                      )}
                      <span>{copiedKey === 'room-msg' ? 'Message Copied!' : 'Copy Invite Message'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleNativeShare()}
                      className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>Share to App...</span>
                    </button>
                  </div>

                  {originInfo.isPrivateDevPreview && (
                    <div className="rounded-xl border border-sky-400/30 bg-sky-950/35 px-3.5 py-2.5 text-[11px] text-sky-100 leading-relaxed">
                      <strong className="text-sky-200">Multiplayer Tip:</strong> You are currently on a private preview URL. For friends outside your account to join your live room, open the Shared App link first so you both connect to the same public server.
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-4 text-center space-y-3">
                  <Swords className="mx-auto h-8 w-8 text-emerald-300" />
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-white">Create an Instant Friend Duel Link</div>
                    <p className="text-xs text-slate-300">
                      Host a private room with your active deck and send a single link — your friend clicks it and lands straight in your match!
                    </p>
                  </div>
                  {canCreateInstantRoom && onCreateInstantRoom ? (
                    <button
                      type="button"
                      disabled={creatingRoom}
                      onClick={onCreateInstantRoom}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <Link2 className="h-4 w-4" />
                      <span>{creatingRoom ? 'Creating Room...' : 'Create Room & Generate Link'}</span>
                    </button>
                  ) : (
                    <p className="text-xs text-amber-200">
                      Enter the game with a legal 70-card deck to host a live friend match room.
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'spectate' && spectateRoomCode && spectateUrl && (
            <>
              <div className="rounded-xl border border-sky-400/30 bg-sky-950/35 p-3.5 text-xs text-sky-100 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-sky-200">
                  <Eye className="h-4 w-4 shrink-0" />
                  <span>Live Spectator Watch Link (Room {spectateRoomCode})</span>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  Friends who click this link can watch the duel live in read-only Spectator Mode. Private hands and face-down Story Plans stay automatically hidden.
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="share-spectate-url-input" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Direct Watch Link
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="share-spectate-url-input"
                    type="text"
                    readOnly
                    value={spectateUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950/90 px-3 font-mono-num text-xs text-sky-200 focus:border-sky-400/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy('spectate-url', spectateUrl, 'Watch link copied to clipboard!')}
                    className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
                  >
                    {copiedKey === 'spectate-url' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedKey === 'spectate-url' ? 'Copied' : 'Copy Link'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('spectate-msg', activeMessage, 'Watch invite message copied!')}
                  className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10"
                >
                  {copiedKey === 'spectate-msg' ? (
                    <Check className="h-4 w-4 text-emerald-300" />
                  ) : (
                    <MessageSquare className="h-4 w-4 text-sky-300" />
                  )}
                  <span>{copiedKey === 'spectate-msg' ? 'Message Copied!' : 'Copy Watch Message'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share Watch Link...</span>
                </button>
              </div>
            </>
          )}

          {shareFeedback && (
            <div className="rounded-lg border border-emerald-400/30 bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-200">
              {shareFeedback}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
