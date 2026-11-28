import React, { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Eye,
  Globe,
  Link2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Swords,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type { DeckList } from '../../types/card';
import type {
  CustomRoomFormat,
  CustomRoomSummary,
  CustomRoomVisibility,
  SpectatableMatchSummary,
} from '../../types/multiplayerHub';
import type { FriendEntry } from '../../types/social';
import {
  buildRoomInviteUrl,
  buildShareMessage,
  buildSpectateMatchUrl,
  copyTextToClipboard,
  resolveShareOrigin,
  shareViaNativeOrClipboard,
} from '../../utils/shareLinks';

interface CustomRoomPanelProps {
  activeRoom: CustomRoomSummary | null;
  myPlayerId: string;
  myUserId?: string;
  hasLegalDeck: boolean;
  decks?: DeckList[];
  activeDeckId?: string;
  onSelectActiveDeck?: (deckId: string) => void;
  publicRooms: CustomRoomSummary[];
  invitedRooms: CustomRoomSummary[];
  liveMatches: SpectatableMatchSummary[];
  friends: FriendEntry[];
  onCreateCustomRoom: (params: {
    roomName: string;
    visibility: CustomRoomVisibility;
    password?: string;
    format: CustomRoomFormat;
    allowSpectators: boolean;
  }) => void;
  onJoinCustomRoom: (roomCode: string, password?: string) => void;
  onUpdateRoomSettings: (params: {
    roomName?: string;
    visibility?: CustomRoomVisibility;
    password?: string;
    format?: CustomRoomFormat;
    allowSpectators?: boolean;
  }) => void;
  onSetReady: (ready: boolean) => void;
  onStartRoomMatch: () => void;
  onKickGuest: () => void;
  onLeaveRoom: () => void;
  onInviteFriendToRoom: (friendUserId: string, roomCode: string) => Promise<boolean>;
  onSpectateMatch: (roomCode: string) => void;
  onRefresh: () => void;
}

export const CustomRoomPanel: React.FC<CustomRoomPanelProps> = ({
  activeRoom,
  myPlayerId,
  myUserId,
  hasLegalDeck,
  decks,
  activeDeckId,
  onSelectActiveDeck,
  publicRooms,
  invitedRooms,
  liveMatches,
  friends,
  onCreateCustomRoom,
  onJoinCustomRoom,
  onUpdateRoomSettings,
  onSetReady,
  onStartRoomMatch,
  onKickGuest,
  onLeaveRoom,
  onInviteFriendToRoom,
  onSpectateMatch,
  onRefresh,
}) => {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [visibility, setVisibility] = useState<CustomRoomVisibility>('public');
  const [password, setPassword] = useState('');
  const [format, setFormat] = useState<CustomRoomFormat>('casual');
  const [allowSpectators, setAllowSpectators] = useState(true);

  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [passwordModalRoom, setPasswordModalRoom] = useState<CustomRoomSummary | null>(null);
  const [modalPassword, setModalPassword] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [copiedSpectateCode, setCopiedSpectateCode] = useState<string | null>(null);
  const [editingSettings, setEditingSettings] = useState(false);
  const [inviteFriendId, setInviteFriendId] = useState('');
  const [inviting, setInviting] = useState(false);
  const originInfo = resolveShareOrigin();

  const onlineFriends = friends.filter(
    (f) => f.profile.presence.status !== 'offline' && f.profile.presence.status !== 'in_match'
  );

  // Active Multiplayer Lobby View (Unified for Private Invite Rooms & Custom Rooms)
  if (activeRoom && activeRoom.status === 'waiting') {
    const seat0 = activeRoom.players.find((p) => p.seatIndex === 0);
    const seat1 = activeRoom.players.find((p) => p.seatIndex === 1);
    const isHost =
      (myUserId && activeRoom.hostUserId === myUserId) || activeRoom.hostPlayerId === myPlayerId;
    const mySeat = isHost ? seat0 : seat1;
    const bothSeated = Boolean(seat0 && seat1);
    const bothConnected = Boolean(seat0?.connected && seat1?.connected);
    const bothReady = Boolean(seat0?.ready && seat1?.ready);
    const canStart = isHost && bothSeated && bothConnected && bothReady;

    const lobbyStatusLabel = !seat1
      ? 'WAITING FOR OPPONENT'
      : !bothConnected
        ? 'WAITING FOR RECONNECTION'
        : bothReady
          ? 'BOTH PLAYERS READY — START MATCH'
          : 'OPPONENT JOINED — CONFIRM READY';

    const lobbyStatusClass = !seat1
      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
      : bothReady && bothConnected
        ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
        : 'border-sky-400/40 bg-sky-500/15 text-sky-200';

    return (
      <section className="rounded-2xl border border-amber-400/40 bg-[#171436] p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className={`rounded-md border px-2 py-0.5 uppercase tracking-wide ${lobbyStatusClass}`}>
                {lobbyStatusLabel}
              </span>
              <span className="text-slate-300">
                {activeRoom.visibility === 'public' ? 'Public Room' : 'Private Match'} ·{' '}
                {activeRoom.format === 'casual'
                  ? 'Casual'
                  : activeRoom.format === 'ranked_unrated'
                    ? 'Competitive (Unrated)'
                    : 'Tournament'}
              </span>
              {activeRoom.hasPassword && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Lock className="h-3 w-3" /> Password Protected
                </span>
              )}
            </div>
            <h3 className="font-display text-lg font-bold text-white">{activeRoom.roomName}</h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void copyTextToClipboard(activeRoom.roomCode);
                setCopiedCode(true);
                window.setTimeout(() => setCopiedCode(false), 1800);
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-400/40 bg-slate-950 px-3 font-mono-num text-xs font-bold text-amber-300 hover:bg-slate-900"
            >
              <span>Room {activeRoom.roomCode}</span>
              {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              <X className="h-3.5 w-3.5" />
              <span>{isHost ? 'Cancel Room' : 'Leave Room'}</span>
            </button>
          </div>
        </div>

        {/* Synchronized Player Seats */}
        <div className="grid gap-3 sm:grid-cols-2">
          {/* Seat 0 (Host) */}
          <div className="rounded-xl border border-amber-400/30 bg-slate-950/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-amber-300">
                <Crown className="h-3.5 w-3.5" /> Host (Player 1)
              </span>
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <span className={seat0?.connected ? 'text-emerald-300' : 'text-amber-300'}>
                  {seat0?.connected ? 'Connected' : 'Reconnecting...'}
                </span>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                    seat0?.ready ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {seat0?.ready ? 'Ready' : 'Not Ready'}
                </span>
              </div>
            </div>
            <div className="text-sm font-bold text-white">{seat0?.displayName ?? 'Host'}</div>
            <div className="text-[11px] text-slate-300">
              Deck: <span className="font-semibold text-amber-100">{seat0?.deckName ?? 'Legal 70-Card Deck'}</span>
            </div>
          </div>

          {/* Seat 1 (Challenger) */}
          <div className="rounded-xl border border-white/10 bg-slate-950/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase text-sky-300">Opponent (Player 2)</span>
              {seat1 ? (
                <div className="flex items-center gap-2 text-[11px] font-bold">
                  <span className={seat1.connected ? 'text-emerald-300' : 'text-amber-300'}>
                    {seat1.connected ? 'Connected' : 'Reconnecting...'}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      seat1.ready ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-200'
                    }`}
                  >
                    {seat1.ready ? 'Ready' : 'Not Ready'}
                  </span>
                </div>
              ) : (
                <span className="text-[11px] font-semibold text-amber-200">Waiting for Opponent</span>
              )}
            </div>
            {seat1 ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{seat1.displayName}</div>
                  <div className="text-[11px] text-slate-300 truncate">
                    Deck: <span className="font-semibold text-sky-100">{seat1.deckName}</span>
                  </div>
                </div>
                {isHost && (
                  <button
                    type="button"
                    onClick={onKickGuest}
                    className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/15 px-2.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-300">
                Send the invitation link below to your friend. Your room stays saved on the server even if you switch apps or refresh.
              </div>
            )}
          </div>
        </div>

        {/* Live Lobby Deck Selector (updates both players in real time) */}
        {decks && decks.length > 0 && onSelectActiveDeck && (
          <div className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-3 sm:flex-row sm:items-center sm:justify-between">
            <label htmlFor="lobby-deck-select" className="text-xs font-semibold text-slate-200">
              Your Match Deck (switching resets your Ready check):
            </label>
            <select
              id="lobby-deck-select"
              value={activeDeckId ?? decks[0]?.id ?? ''}
              onChange={(e) => onSelectActiveDeck(e.target.value)}
              className="min-h-[40px] rounded-lg border border-white/15 bg-slate-900 px-3 text-xs font-semibold text-white sm:min-w-[240px]"
            >
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.mainDeckIds.length} Main / {d.storyDeckIds.length} Story)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Shareable Private Match Invitation Link Bar */}
        {(() => {
          const roomUrl = buildRoomInviteUrl(activeRoom.roomCode, {
            fromName: seat0?.displayName ?? activeRoom.hostDisplayName,
            inviteToken: activeRoom.inviteToken,
            usePublicOrigin: !originInfo.isPrivateDevPreview,
          });
          const roomMsg = buildShareMessage('room', roomUrl, {
            fromName: seat0?.displayName ?? activeRoom.hostDisplayName,
            roomCode: activeRoom.roomCode,
            hasPassword: activeRoom.hasPassword,
          });
          return (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/25 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-200">
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Direct Match Invitation Link</span>
                </span>
                {activeRoom.hasPassword && (
                  <span className="text-[11px] text-amber-200">
                    Share room password separately (never embedded in URL)
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  readOnly
                  value={roomUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Private match invitation link"
                  className="min-h-[44px] w-full flex-1 rounded-lg border border-white/15 bg-slate-950/90 px-3 font-mono-num text-xs text-emerald-200 select-all"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(roomUrl);
                      if (ok) {
                        setCopiedInviteLink(true);
                        window.setTimeout(() => setCopiedInviteLink(false), 2000);
                      }
                    }}
                    className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    {copiedInviteLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedInviteLink ? 'Copied!' : 'Copy Invitation'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const outcome = await shareViaNativeOrClipboard({
                        title: `Legends of Equestria — ${activeRoom.roomName}`,
                        text: roomMsg,
                        url: roomUrl,
                      });
                      if (outcome === 'copied') {
                        setCopiedInviteLink(true);
                        window.setTimeout(() => setCopiedInviteLink(false), 2000);
                      }
                    }}
                    className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share Invitation</span>
                  </button>
                </div>
              </div>

              {(originInfo.isPrivateDevPreview || originInfo.isLocalhost) && (
                <div className="rounded-lg border border-amber-400/35 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-100 leading-relaxed">
                  {originInfo.isPrivateDevPreview ? (
                    <>
                      <strong className="text-amber-200">Public Link Notice:</strong> You are currently on the private developer preview (<span className="font-mono-num">ais-dev-</span>). For a friend on another device to open your link without your Google login, both players should play on the public Shared App URL (<span className="font-mono-num">{originInfo.publicOrigin}</span>) or your deployed public domain.
                    </>
                  ) : (
                    <>
                      <strong className="text-amber-200">Localhost Notice:</strong> You are running on <span className="font-mono-num">{originInfo.currentOrigin}</span>. Friends on separate networks need your deployed public URL to join.
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Invite Friend Row (Host only, when seat 2 open) */}
        {isHost && !seat1 && onlineFriends.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-slate-950/60 p-2.5 text-xs">
            <select
              value={inviteFriendId}
              onChange={(e) => setInviteFriendId(e.target.value)}
              className="min-h-[40px] flex-1 rounded-lg border border-white/15 bg-slate-900 px-2.5 text-xs text-white"
            >
              <option value="">Select an online friend to invite directly...</option>
              {onlineFriends.map((f) => (
                <option key={f.profile.userId} value={f.profile.userId}>
                  {f.profile.displayName} ({f.profile.presence.activityLabel})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!inviteFriendId || inviting}
              onClick={async () => {
                if (!inviteFriendId) return;
                setInviting(true);
                await onInviteFriendToRoom(inviteFriendId, activeRoom.roomCode);
                setInviting(false);
                setInviteFriendId('');
              }}
              className="min-h-[40px] rounded-lg bg-sky-500 px-3 font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-45"
            >
              {inviting ? 'Sending...' : 'Send Room Invite'}
            </button>
          </div>
        )}

        {/* Dual Readiness & Match Start Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Both Host AND Challenger get their own explicit Ready toggle */}
          <button
            type="button"
            disabled={!hasLegalDeck}
            onClick={() => onSetReady(!mySeat?.ready)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition ${
              isHost ? 'flex-1 sm:flex-none sm:min-w-[190px]' : 'w-full'
            } ${
              mySeat?.ready
                ? 'border border-emerald-400/45 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-45'
            }`}
          >
            <Check className="h-4 w-4" />
            <span>{mySeat?.ready ? 'Ready! (Click to Unready)' : 'Confirm Ready'}</span>
          </button>

          {isHost && (
            <>
              <button
                type="button"
                onClick={() => setEditingSettings((v) => !v)}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>{editingSettings ? 'Hide Settings' : 'Settings'}</span>
              </button>
              <button
                type="button"
                disabled={!canStart}
                onClick={onStartRoomMatch}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-400"
              >
                <Play className="h-4 w-4" />
                <span>
                  {!seat1
                    ? 'Waiting for Opponent...'
                    : !bothConnected
                      ? 'Waiting for Both Players to Connect...'
                      : !seat0?.ready
                        ? 'Click Confirm Ready First'
                        : !seat1.ready
                          ? 'Waiting for Opponent to Ready Up...'
                          : 'Start Duel Now'}
                </span>
              </button>
            </>
          )}
        </div>

        {/* Host Live Settings Editor */}
        {isHost && editingSettings && (
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3 space-y-2.5 text-xs">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Visibility</span>
                <select
                  value={activeRoom.visibility}
                  onChange={(e) => onUpdateRoomSettings({ visibility: e.target.value as CustomRoomVisibility })}
                  className="min-h-[40px] w-full rounded-lg border border-white/15 bg-slate-900 px-2.5 text-xs text-white"
                >
                  <option value="public">Public (Listed in Browser)</option>
                  <option value="private">Private (Invitation Link / Code Only)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Spectators</span>
                <select
                  value={activeRoom.allowSpectators ? 'allow' : 'deny'}
                  onChange={(e) => onUpdateRoomSettings({ allowSpectators: e.target.value === 'allow' })}
                  className="min-h-[40px] w-full rounded-lg border border-white/15 bg-slate-900 px-2.5 text-xs text-white"
                >
                  <option value="allow">Allow Spectators (Read-Only)</option>
                  <option value="deny">Disable Spectators</option>
                </select>
              </label>
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {/* Create Custom Room & Direct Code Join */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Plus className="h-4 w-4 text-amber-400" />
              <span>Create Custom Room</span>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="text-xs font-semibold text-sky-300 hover:underline"
            >
              {showCreateForm ? 'Compact' : 'Configure Options'}
            </button>
          </div>
          <p className="text-xs text-slate-300">
            Host a public room in the Arena browser or a password-protected private room with ready-check controls.
          </p>

          {showCreateForm ? (
            <div className="space-y-2.5 text-xs">
              <input
                type="text"
                maxLength={48}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Room name (e.g. Ponyville Friendly Bo1)"
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as CustomRoomVisibility)}
                  className="min-h-[40px] rounded-xl border border-white/15 bg-slate-950 px-2.5 text-xs text-white"
                >
                  <option value="public">Public Room</option>
                  <option value="private">Private Room</option>
                </select>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as CustomRoomFormat)}
                  className="min-h-[40px] rounded-xl border border-white/15 bg-slate-950 px-2.5 text-xs text-white"
                >
                  <option value="casual">Casual Format</option>
                  <option value="ranked_unrated">Competitive (Unrated)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <input
                  type="password"
                  maxLength={40}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Optional password"
                  className="min-h-[40px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500"
                />
                <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={allowSpectators}
                    onChange={(e) => setAllowSpectators(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  <span>Allow Spectators</span>
                </label>
              </div>
              <button
                type="button"
                disabled={!hasLegalDeck}
                onClick={() =>
                  onCreateCustomRoom({
                    roomName: roomName.trim(),
                    visibility,
                    password: password.trim() || undefined,
                    format,
                    allowSpectators,
                  })
                }
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
              >
                <Swords className="h-4 w-4" />
                <span>Create Custom Room</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!hasLegalDeck}
                onClick={() =>
                  onCreateCustomRoom({
                    roomName: '',
                    visibility: 'public',
                    format: 'casual',
                    allowSpectators: true,
                  })
                }
                className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Host Public Room</span>
              </button>
              <button
                type="button"
                disabled={!hasLegalDeck}
                onClick={() =>
                  onCreateCustomRoom({
                    roomName: '',
                    visibility: 'private',
                    format: 'casual',
                    allowSpectators: false,
                  })
                }
                className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-45"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Host Private Room</span>
              </button>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Users className="h-4 w-4 text-sky-400" />
              <span>Join Room by Code</span>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="flex min-h-[30px] items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] text-slate-300 hover:bg-white/10"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Refresh</span>
            </button>
          </div>
          <p className="text-xs text-slate-300">
            Enter a 6-character room code (and password if protected) to enter a custom or tournament duel room.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              maxLength={10}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="CODE (e.g. A7K9P2)"
              className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-slate-950 px-3 font-mono-num text-xs font-bold uppercase tracking-wider text-white placeholder:text-slate-500"
            />
            <input
              type="password"
              maxLength={40}
              value={joinPassword}
              onChange={(e) => setJoinPassword(e.target.value)}
              placeholder="Password (if any)"
              className="min-h-[42px] sm:w-36 rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="button"
              disabled={!hasLegalDeck || !joinCode.trim()}
              onClick={() => onJoinCustomRoom(joinCode.trim().toUpperCase(), joinPassword.trim() || undefined)}
              className="min-h-[42px] rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-45"
            >
              Join
            </button>
          </div>
        </section>
      </div>

      {/* Invited Private / Tournament Rooms */}
      {invitedRooms.length > 0 && (
        <section className="rounded-2xl border border-amber-400/35 bg-amber-950/20 p-4 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Your Invited &amp; Tournament Rooms ({invitedRooms.length})
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {invitedRooms.map((room) => (
              <div
                key={room.roomCode}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/75 p-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-white">{room.roomName}</div>
                  <div className="font-mono-num text-[11px] text-amber-300">
                    {room.roomCode} · Host: {room.hostDisplayName}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!hasLegalDeck}
                  onClick={() =>
                    room.hasPassword ? setPasswordModalRoom(room) : onJoinCustomRoom(room.roomCode)
                  }
                  className="min-h-[36px] shrink-0 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
                >
                  Enter Room
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Public Rooms & Live Spectatable Matches */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
              <Globe className="h-4 w-4" />
              <span>Public Room Browser ({publicRooms.length})</span>
            </div>
          </div>
          {publicRooms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/45 p-4 text-center text-xs text-slate-400">
              No open public custom rooms right now. Host one above to invite the community!
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
              {publicRooms.map((room) => (
                <div
                  key={room.roomCode}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/75 p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-white">{room.roomName}</span>
                      {room.hasPassword && <Lock className="h-3 w-3 shrink-0 text-amber-300" />}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Host: <span className="text-slate-200">{room.hostDisplayName}</span> ·{' '}
                      <span className="font-mono-num text-amber-200">{room.roomCode}</span> ·{' '}
                      {room.players.length}/{room.maxPlayers}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!hasLegalDeck}
                    onClick={() =>
                      room.hasPassword ? setPasswordModalRoom(room) : onJoinCustomRoom(room.roomCode)
                    }
                    className="min-h-[36px] shrink-0 rounded-lg bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-45"
                  >
                    Join
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-300">
              <Eye className="h-4 w-4" />
              <span>Live Matches — Spectate ({liveMatches.length})</span>
            </div>
            <span className="text-[10px] text-slate-400">Strictly Read-Only</span>
          </div>
          {liveMatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/45 p-4 text-center text-xs text-slate-400">
              No spectatable live matches are currently underway.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
              {liveMatches.map((m) => (
                <div
                  key={m.roomCode}
                  className="flex items-center justify-between gap-2 rounded-xl border border-purple-400/20 bg-slate-950/75 p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-white">
                      {m.player0Name} vs {m.player1Name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                      <span className="capitalize text-amber-200">{m.mode}</span>
                      <span>· Turn {m.turnNumber}</span>
                      <span>· {m.spectatorCount} watching</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        const watchUrl = buildSpectateMatchUrl(m.roomCode, {
                          usePublicOrigin: !originInfo.isPrivateDevPreview,
                        });
                        const ok = await copyTextToClipboard(watchUrl);
                        if (ok) {
                          setCopiedSpectateCode(m.roomCode);
                          window.setTimeout(
                            () => setCopiedSpectateCode((cur) => (cur === m.roomCode ? null : cur)),
                            2000
                          );
                        }
                      }}
                      title="Copy direct watch link to share with friends"
                      aria-label={`Copy watch link for room ${m.roomCode}`}
                      className="flex min-h-[36px] items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                    >
                      {copiedSpectateCode === m.roomCode ? (
                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5 text-sky-300" />
                      )}
                      <span className="hidden sm:inline">
                        {copiedSpectateCode === m.roomCode ? 'Copied' : 'Share'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSpectateMatch(m.roomCode)}
                      className="flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-purple-400/45 bg-purple-500/20 px-3 text-xs font-bold text-purple-100 hover:bg-purple-500/30"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Watch</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Password Prompt Modal */}
      {passwordModalRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPasswordModalRoom(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-amber-400/35 bg-[#12102b] p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Lock className="h-4 w-4 text-amber-400" />
              <span>Password Required</span>
            </div>
            <p className="text-xs text-slate-300">
              Enter the password for <span className="font-bold text-white">{passwordModalRoom.roomName}</span> (
              <span className="font-mono-num text-amber-300">{passwordModalRoom.roomCode}</span>).
            </p>
            <input
              type="password"
              autoFocus
              value={modalPassword}
              onChange={(e) => setModalPassword(e.target.value)}
              placeholder="Room password"
              className="min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPasswordModalRoom(null);
                  setModalPassword('');
                }}
                className="min-h-[38px] rounded-lg border border-white/15 px-3 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!modalPassword.trim()}
                onClick={() => {
                  onJoinCustomRoom(passwordModalRoom.roomCode, modalPassword.trim());
                  setPasswordModalRoom(null);
                  setModalPassword('');
                }}
                className="min-h-[38px] rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
              >
                Enter Room
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
