import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Clock,
  Copy,
  LogIn,
  Search,
  ShieldBan,
  Star,
  Swords,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser } from '../auth/authClient';
import { getPresenceDotClass, getPresenceLabelClass } from './PlayerBannerCard';
import { PonyAvatarSvg } from './PonyAvatarSvg';
import type { BlockedChatUser } from '../types/chat';
import type {
  FriendEntry,
  FriendRequestEntry,
  MatchInviteRecord,
  PlayerPresenceInfo,
  PublicPlayerProfile,
} from '../types/social';

interface SocialFriendsPanelProps {
  currentUser: AuthUser | null;
  friends: FriendEntry[];
  incomingRequests: FriendRequestEntry[];
  outgoingRequests: FriendRequestEntry[];
  incomingInvites: MatchInviteRecord[];
  outgoingInvites: MatchInviteRecord[];
  blockedUsers: BlockedChatUser[];
  myPresence: PlayerPresenceInfo;
  hasLegalActiveDeck: boolean;
  unreadNotificationsCount?: number;
  onSearchPlayers: (query: string) => Promise<{ ok: boolean; players?: PublicPlayerProfile[]; error?: string }>;
  onViewProfile: (userId: string, initialProfile?: PublicPlayerProfile) => void;
  onSendFriendRequest: (userId: string) => Promise<boolean>;
  onRespondFriendRequest: (requestId: string, action: 'accept' | 'decline' | 'cancel') => Promise<boolean>;
  onRemoveFriend?: (userId: string) => Promise<boolean>;
  onToggleFavoriteFriend?: (userId: string) => Promise<boolean>;
  onSendMatchInvite: (userId: string) => Promise<boolean>;
  onRespondMatchInvite: (inviteId: string, action: 'accept' | 'decline' | 'cancel') => Promise<boolean>;
  onUnblockUser: (userId: string) => Promise<void>;
  onOpenNotifications?: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
}

export const SocialFriendsPanel: React.FC<SocialFriendsPanelProps> = ({
  currentUser,
  friends,
  incomingRequests,
  outgoingRequests,
  incomingInvites,
  outgoingInvites,
  blockedUsers,
  myPresence,
  hasLegalActiveDeck,
  unreadNotificationsCount = 0,
  onSearchPlayers,
  onViewProfile,
  onSendFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  onToggleFavoriteFriend,
  onSendMatchInvite,
  onRespondMatchInvite,
  onUnblockUser,
  onOpenNotifications,
  onOpenAuth,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PublicPlayerProfile[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showBlocked, setShowBlocked] = useState(false);
  const [copiedSelfId, setCopiedSelfId] = useState(false);
  const [presenceFilter, setPresenceFilter] = useState<
    'all' | 'favorites' | 'online' | 'in_match' | 'away' | 'offline'
  >('all');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (incomingInvites.length === 0 && outgoingInvites.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [incomingInvites.length, outgoingInvites.length]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchError('Enter at least 2 characters (name, username, or Player ID).');
      setSearchResults(null);
      return;
    }
    setSearching(true);
    setSearchError(null);
    const res = await onSearchPlayers(trimmed);
    setSearching(false);
    if (!res.ok) {
      setSearchError(res.error || 'Search failed.');
      setSearchResults(null);
      return;
    }
    setSearchResults(res.players ?? []);
  };

  if (!currentUser) {
    return (
      <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Users className="h-4 w-4 text-sky-400" />
          <span>Friends &amp; Online Presence</span>
        </div>
        <p className="text-xs leading-relaxed text-slate-300">
          Sign in or create an account to add friends, see live online status, send direct match invitations, and save your social list across devices.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth('register')}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Create Account</span>
          </button>
        </div>
      </section>
    );
  }

  const onlineFriends = useMemo(
    () => friends.filter((f) => f.profile.presence.status !== 'offline'),
    [friends]
  );
  const filteredFriends = useMemo(() => {
    if (presenceFilter === 'all') return friends;
    if (presenceFilter === 'favorites') {
      return friends.filter((f) => Boolean(f.isFavorite));
    }
    if (presenceFilter === 'online') {
      return friends.filter(
        (f) =>
          f.profile.presence.status === 'online' ||
          f.profile.presence.status === 'in_lobby' ||
          f.profile.presence.status === 'searching_match' ||
          f.profile.presence.status === 'spectating'
      );
    }
    return friends.filter((f) => f.profile.presence.status === presenceFilter);
  }, [friends, presenceFilter]);

  const filteredOnline = filteredFriends.filter((f) => f.profile.presence.status !== 'offline');
  const filteredOffline = filteredFriends.filter((f) => f.profile.presence.status === 'offline');

  const renderFriendRow = (entry: FriendEntry) => {
    const p = entry.profile;
    const isOffline = p.presence.status === 'offline';
    const isBusyInMatch = p.presence.status === 'in_match';
    const hasPendingInvite = outgoingInvites.some((inv) => inv.toUserId === p.userId && inv.status === 'pending');
    const canInvite = !isOffline && !isBusyInMatch && !hasPendingInvite && hasLegalActiveDeck;

    return (
      <div
        key={entry.friendshipId}
        className="flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2"
      >
        <button
          type="button"
          onClick={() => onViewProfile(p.userId, p)}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-slate-900">
            {p.avatar ? (
              <PonyAvatarSvg avatar={p.avatar} size={40} />
            ) : (
              <span className="font-display text-sm font-bold text-amber-300">
                {p.displayName[0]?.toUpperCase() || '?'}
              </span>
            )}
            <span
              aria-label={p.presence.activityLabel}
              className={`absolute bottom-0.5 right-0.5 h-2.5 w-2.5 rounded-full border border-slate-950 ${getPresenceDotClass(
                p.presence.status
              )}`}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-bold text-white hover:underline">{p.displayName}</span>
              {p.competitive?.rankTierName && (
                <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono-num text-[9px] font-bold text-amber-200">
                  {p.stats.elo}
                </span>
              )}
            </div>
            <div className={`truncate text-[11px] ${getPresenceLabelClass(p.presence.status)}`}>
              Lv.{p.level} · {p.presence.activityLabel}
              {(p.mutualFriendsCount ?? 0) > 0 && ` · ${p.mutualFriendsCount} mutual`}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleFavoriteFriend && (
            <button
              type="button"
              disabled={busyKey === `fav:${p.userId}`}
              aria-label={entry.isFavorite ? `Unfavorite ${p.displayName}` : `Favorite ${p.displayName}`}
              title={entry.isFavorite ? 'Remove from favourites' : 'Pin to favourites'}
              onClick={async () => {
                setBusyKey(`fav:${p.userId}`);
                await onToggleFavoriteFriend(p.userId);
                setBusyKey(null);
              }}
              className={`flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border transition ${
                entry.isFavorite
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                  : 'border-white/10 bg-white/5 text-slate-400 hover:border-amber-400/35 hover:text-amber-200'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${entry.isFavorite ? 'fill-amber-300' : ''}`} />
            </button>
          )}
          {!isOffline && (
            <button
              type="button"
              disabled={!canInvite || busyKey === `inv:${p.userId}`}
              onClick={async () => {
                setBusyKey(`inv:${p.userId}`);
                await onSendMatchInvite(p.userId);
                setBusyKey(null);
              }}
              title={
                !hasLegalActiveDeck
                  ? 'Select a legal active deck first'
                  : isBusyInMatch
                    ? 'Friend is already in a match'
                    : hasPendingInvite
                      ? 'Invite already sent'
                      : `Invite ${p.displayName} to duel`
              }
              className="flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-400"
            >
              <Swords className="h-3.5 w-3.5" />
              <span>{hasPendingInvite ? 'Sent' : isBusyInMatch ? 'In Match' : 'Invite'}</span>
            </button>
          )}
          {onRemoveFriend && (
            confirmRemoveId === p.userId ? (
              <button
                type="button"
                disabled={busyKey === `rm:${p.userId}`}
                onClick={async () => {
                  setBusyKey(`rm:${p.userId}`);
                  await onRemoveFriend(p.userId);
                  setConfirmRemoveId(null);
                  setBusyKey(null);
                }}
                className="min-h-[36px] rounded-lg bg-rose-600 px-2 text-[10px] font-bold text-white hover:bg-rose-500"
              >
                Confirm
              </button>
            ) : (
              <button
                type="button"
                aria-label={`Remove ${p.displayName}`}
                title="Remove friend"
                onClick={() => setConfirmRemoveId(p.userId)}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 hover:border-rose-400/40 hover:text-rose-300"
              >
                <UserMinus className="h-3.5 w-3.5" />
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-4">
      {/* Header & Own ID Share */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Users className="h-4 w-4 text-sky-400" />
            <span>Friends ({friends.length})</span>
          </div>
          <div className="flex items-center gap-2">
            <div className={`text-[11px] font-medium ${getPresenceLabelClass(myPresence.status)}`}>
              {onlineFriends.length} Active · {myPresence.activityLabel}
            </div>
            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                className="relative flex min-h-[32px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 text-[11px] font-semibold text-amber-200 hover:bg-white/10"
              >
                <Bell className="h-3.5 w-3.5" />
                {unreadNotificationsCount > 0 && (
                  <span className="rounded bg-rose-500 px-1 font-mono-num text-[10px] font-bold text-white">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/65 px-3 py-1.5 text-[11px]">
          <div className="min-w-0 truncate text-slate-300">
            Your ID: <span className="font-mono-num text-amber-200 select-all">{currentUser.id}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(currentUser.id);
              setCopiedSelfId(true);
              window.setTimeout(() => setCopiedSelfId(false), 1800);
            }}
            className="flex min-h-[30px] shrink-0 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 text-[10px] font-semibold text-slate-200 hover:bg-white/10"
          >
            {copiedSelfId ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copiedSelfId ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {/* Incoming Match Invitations */}
      {incomingInvites.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-400/45 bg-amber-950/25 p-3">
          <div className="text-xs font-bold text-amber-200">
            Incoming Match Invitations ({incomingInvites.length})
          </div>
          {incomingInvites.map((inv) => {
            const secsLeft = Math.max(0, Math.ceil((inv.expiresAt - nowMs) / 1000));
            return (
              <div
                key={inv.id}
                className="flex flex-col gap-2 rounded-xl border border-white/10 bg-slate-950/80 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-white">
                      {inv.fromProfile?.displayName || 'Friend'} invited you to duel!
                    </div>
                    <div className="font-mono-num text-[11px] text-amber-300">
                      Room {inv.roomCode} · Expires in {secsLeft}s
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyKey === inv.id}
                    onClick={async () => {
                      setBusyKey(inv.id);
                      await onRespondMatchInvite(inv.id, 'accept');
                      setBusyKey(null);
                    }}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Accept &amp; Join</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === inv.id}
                    onClick={async () => {
                      setBusyKey(inv.id);
                      await onRespondMatchInvite(inv.id, 'decline');
                      setBusyKey(null);
                    }}
                    className="flex min-h-[40px] items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Decline</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Outgoing Match Invitations */}
      {outgoingInvites.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-sky-400/30 bg-sky-950/25 p-2.5">
          {outgoingInvites.map((inv) => {
            const secsLeft = Math.max(0, Math.ceil((inv.expiresAt - nowMs) / 1000));
            return (
              <div key={inv.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 truncate text-sky-200">
                  Invite sent to <span className="font-bold text-white">{inv.toProfile?.displayName || 'Friend'}</span>{' '}
                  <span className="font-mono-num text-[10px] text-slate-400">({secsLeft}s)</span>
                </div>
                <button
                  type="button"
                  onClick={() => void onRespondMatchInvite(inv.id, 'cancel')}
                  className="min-h-[30px] shrink-0 rounded-md border border-white/15 bg-white/5 px-2 text-[11px] font-medium text-slate-300 hover:bg-white/10"
                >
                  Cancel
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Search Players */}
      <form onSubmit={handleSearch} className="space-y-2">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search display name, username, or ID..."
            className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={searching}
            className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" />
            <span>{searching ? '...' : 'Find'}</span>
          </button>
        </div>
        {searchError && <div className="text-[11px] text-rose-300">{searchError}</div>}

        {searchResults && (
          <div className="rounded-xl border border-sky-400/30 bg-slate-950/85 p-2.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-sky-200">
              <span>Search Results ({searchResults.length})</span>
              <button
                type="button"
                onClick={() => setSearchResults(null)}
                className="text-slate-400 hover:text-white"
              >
                Clear
              </button>
            </div>
            {searchResults.length === 0 ? (
              <div className="text-xs text-slate-400">No matching players found.</div>
            ) : (
              searchResults.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile(p.userId, p)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-slate-900">
                      {p.avatar ? (
                        <PonyAvatarSvg avatar={p.avatar} size={32} />
                      ) : (
                        <span className="text-xs font-bold text-amber-200">{p.displayName[0]}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-white hover:underline">{p.displayName}</div>
                      <div className="truncate font-mono-num text-[10px] text-slate-400">
                        {p.publicTag} · Lv.{p.level}
                      </div>
                    </div>
                  </button>

                  {p.friendshipStatus === 'none' ? (
                    <button
                      type="button"
                      disabled={busyKey === `add:${p.userId}`}
                      onClick={async () => {
                        setBusyKey(`add:${p.userId}`);
                        const ok = await onSendFriendRequest(p.userId);
                        if (ok) {
                          setSearchResults((prev) =>
                            prev ? prev.map((x) => (x.userId === p.userId ? { ...x, friendshipStatus: 'outgoing_pending' } : x)) : null
                          );
                        }
                        setBusyKey(null);
                      }}
                      className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-sky-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-sky-400"
                    >
                      <UserPlus className="h-3 w-3" />
                      <span>Add</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onViewProfile(p.userId, p)}
                      className="min-h-[34px] shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-medium text-slate-300"
                    >
                      {p.friendshipStatus === 'friends'
                        ? 'Friends'
                        : p.friendshipStatus === 'outgoing_pending'
                          ? 'Pending'
                          : p.friendshipStatus === 'incoming_pending'
                            ? 'Respond'
                            : 'Blocked'}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </form>

      {/* Incoming Friend Requests */}
      {incomingRequests.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-emerald-300">
            Friend Requests ({incomingRequests.length})
          </div>
          {incomingRequests.map((req) => (
            <div
              key={req.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-950/20 px-3 py-2"
            >
              <button
                type="button"
                onClick={() => onViewProfile(req.profile.userId, req.profile)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-slate-900">
                  {req.profile.avatar ? (
                    <PonyAvatarSvg avatar={req.profile.avatar} size={32} />
                  ) : (
                    <span className="text-xs font-bold text-amber-200">{req.profile.displayName[0]}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-white hover:underline">
                    {req.profile.displayName}
                  </div>
                  <div className="truncate text-[10px] text-slate-400">
                    Lv.{req.profile.level} · View profile
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void onRespondFriendRequest(req.id, 'accept')}
                  aria-label={`Accept ${req.profile.displayName}`}
                  className="flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Accept</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onRespondFriendRequest(req.id, 'decline')}
                  aria-label={`Decline ${req.profile.displayName}`}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Outgoing Friend Requests */}
      {outgoingRequests.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            <span>Sent Requests ({outgoingRequests.length})</span>
          </div>
          {outgoingRequests.map((req) => (
            <div
              key={req.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/55 px-3 py-1.5 text-xs"
            >
              <button
                type="button"
                onClick={() => onViewProfile(req.profile.userId, req.profile)}
                className="truncate font-medium text-slate-200 hover:underline text-left"
              >
                {req.profile.displayName}
              </button>
              <button
                type="button"
                onClick={() => void onRespondFriendRequest(req.id, 'cancel')}
                className="min-h-[30px] shrink-0 rounded-md border border-white/15 bg-white/5 px-2 text-[11px] text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Presence Filter Tabs + Friends List */}
      <div className="space-y-2.5">
        {friends.length > 0 && (
          <div className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-slate-950/65 p-1">
            {(
              [
                { id: 'all', label: `All (${friends.length})` },
                { id: 'favorites', label: `★ (${friends.filter((f) => f.isFavorite).length})` },
                { id: 'online', label: 'Online' },
                { id: 'in_match', label: 'In Match' },
                { id: 'away', label: 'Away' },
                { id: 'offline', label: 'Offline' },
              ] as const
            ).map((fTab) => (
              <button
                key={fTab.id}
                type="button"
                onClick={() => setPresenceFilter(fTab.id)}
                className={`min-h-[30px] flex-1 rounded-lg px-2 text-[10px] font-bold transition ${
                  presenceFilter === fTab.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {fTab.label}
              </button>
            ))}
          </div>
        )}

        {friends.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/40 p-4 text-center text-xs text-slate-400">
            No friends yet. Search by display name, username, or Player ID above to add duelists!
          </div>
        ) : filteredFriends.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/40 p-4 text-center text-xs text-slate-400">
            No friends currently match the “{presenceFilter.replace('_', ' ')}” filter.
          </div>
        ) : (
          <>
            {filteredOnline.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-emerald-300">
                  Active ({filteredOnline.length})
                </div>
                {filteredOnline.map(renderFriendRow)}
              </div>
            )}
            {filteredOffline.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-400">
                  Offline ({filteredOffline.length})
                </div>
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
                  {filteredOffline.map(renderFriendRow)}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Blocked Players Management */}
      {blockedUsers.length > 0 && (
        <div className="border-t border-white/10 pt-2">
          <button
            type="button"
            onClick={() => setShowBlocked((v) => !v)}
            className="flex min-h-[34px] items-center gap-1.5 text-[11px] font-semibold text-slate-400 hover:text-slate-200"
          >
            <ShieldBan className="h-3.5 w-3.5" />
            <span>{showBlocked ? 'Hide' : 'Manage'} Blocked Players ({blockedUsers.length})</span>
          </button>
          {showBlocked && (
            <div className="mt-2 space-y-1.5">
              {blockedUsers.map((bu) => (
                <div
                  key={bu.userId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/75 px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-slate-300">{bu.displayName}</span>
                  <button
                    type="button"
                    onClick={() => void onUnblockUser(bu.userId)}
                    className="min-h-[30px] rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
