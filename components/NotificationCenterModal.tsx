import React, { useEffect } from 'react';
import { Bell, Check, CheckCheck, Swords, UserCheck, Users, X } from 'lucide-react';
import type { FriendRequestEntry, MatchInviteRecord, SocialNotification } from '../types/social';
import { PonyAvatarSvg } from './PonyAvatarSvg';

interface NotificationCenterModalProps {
  notifications: SocialNotification[];
  incomingRequests: FriendRequestEntry[];
  incomingInvites: MatchInviteRecord[];
  isSignedIn: boolean;
  onClose: () => void;
  onMarkRead: (options: { notificationId?: string; all?: boolean }) => Promise<void> | void;
  onRespondFriendRequest: (requestId: string, action: 'accept' | 'decline') => Promise<boolean> | void;
  onRespondMatchInvite: (inviteId: string, action: 'accept' | 'decline') => Promise<boolean> | void;
  onViewProfile: (userId: string) => void;
  onOpenFriendsPage?: () => void;
  onOpenAuth?: (mode: 'login' | 'register') => void;
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  notifications,
  incomingRequests,
  incomingInvites,
  isSignedIn,
  onClose,
  onMarkRead,
  onRespondFriendRequest,
  onRespondMatchInvite,
  onViewProfile,
  onOpenFriendsPage,
  onOpenAuth,
}) => {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Social Notifications Center"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-amber-300/25 bg-[#151233] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="font-display text-lg font-bold text-white">Notifications &amp; Invites</h2>
              <div className="text-[11px] text-slate-400">
                {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount === 1 ? '' : 's'}` : 'All caught up'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSignedIn && unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void onMarkRead({ all: true })}
                className="flex min-h-[36px] items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 text-[11px] font-semibold text-sky-200 hover:bg-white/10"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {!isSignedIn ? (
            <div className="rounded-xl border border-white/10 bg-slate-950/70 p-5 text-center space-y-3">
              <p className="text-xs leading-relaxed text-slate-300">
                Sign in to receive persistent friend requests, accepted-friend alerts, and live match invitations.
              </p>
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth('login');
                  }}
                  className="min-h-[44px] rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  Sign In
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Active Match Invitations */}
              {incomingInvites.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Active Match Invites ({incomingInvites.length})
                  </div>
                  {incomingInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-400/45 bg-amber-950/25 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {inv.fromProfile?.avatar && <PonyAvatarSvg avatar={inv.fromProfile.avatar} size={36} />}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">
                            {inv.fromProfile?.displayName ?? 'Friend'} invited you to duel!
                          </div>
                          <div className="font-mono-num text-[11px] text-amber-300">Room {inv.roomCode}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await onRespondMatchInvite(inv.id, 'accept');
                            onClose();
                          }}
                          className="flex min-h-[38px] items-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <Swords className="h-3.5 w-3.5" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRespondMatchInvite(inv.id, 'decline')}
                          className="flex min-h-[38px] items-center rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Pending Friend Requests */}
              {incomingRequests.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                    Friend Requests ({incomingRequests.length})
                  </div>
                  {incomingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-400/35 bg-emerald-950/25 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onViewProfile(req.profile.userId);
                          onClose();
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-slate-900">
                          {req.profile.avatar ? (
                            <PonyAvatarSvg avatar={req.profile.avatar} size={36} />
                          ) : (
                            <span className="text-xs font-bold text-amber-200">{req.profile.displayName[0]}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white hover:underline">
                            {req.profile.displayName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Lv.{req.profile.level} · {req.profile.publicTag}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void onRespondFriendRequest(req.id, 'accept')}
                          className="flex min-h-[38px] items-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRespondFriendRequest(req.id, 'decline')}
                          className="flex min-h-[38px] items-center rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Activity & Notification History */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                  Recent Social Activity
                </div>
                {notifications.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/50 p-5 text-center text-xs text-slate-400">
                    No social notifications yet. Add friends in the Friends Roster to get started!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`flex items-start justify-between gap-3 rounded-xl border p-3 text-xs ${
                          n.read
                            ? 'border-white/10 bg-slate-950/55 text-slate-300'
                            : 'border-sky-400/40 bg-sky-950/30 text-white'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />}
                            <span className="font-bold text-white">{n.title}</span>
                            <span className="font-mono-num text-[10px] text-slate-400">
                              {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-200">{n.message}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {n.userId && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!n.read) void onMarkRead({ notificationId: n.id });
                                  onViewProfile(n.userId!);
                                  onClose();
                                }}
                                className="min-h-[30px] rounded-md border border-white/15 bg-white/5 px-2.5 text-[11px] font-medium text-sky-200 hover:bg-white/10"
                              >
                                View Profile
                              </button>
                            )}
                            {!n.read && (
                              <button
                                type="button"
                                onClick={() => void onMarkRead({ notificationId: n.id })}
                                className="flex min-h-[30px] items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 text-[11px] font-medium text-slate-300 hover:bg-white/10"
                              >
                                <Check className="h-3 w-3" />
                                <span>Mark read</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {onOpenFriendsPage && (
          <div className="border-t border-white/10 bg-slate-950/60 px-5 py-3 flex justify-end">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFriendsPage();
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Open Friends Roster</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
