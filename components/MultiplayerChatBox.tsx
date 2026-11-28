import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Flag,
  LogIn,
  MessageCircle,
  Send,
  ShieldBan,
  Smile,
  UserCheck,
  UserPlus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { AuthUser } from '../auth/authClient';
import { PonyAvatarSvg } from './PonyAvatarSvg';
import type { BlockedChatUser, ChatChannelType, ChatMessage } from '../types/chat';
import type { PonyAvatar } from '../types/rpg';

const QUICK_EMOJIS = ['👋', '😊', '✨', '🎉', '🤝', '🔥', '😅', '💖'] as const;
const REPORT_REASONS = ['Spam', 'Harassment', 'Inappropriate', 'Other'] as const;

function formatChatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function normalizeSpeakerAvatar(
  raw: Partial<PonyAvatar> | null | undefined,
  fallback?: PonyAvatar | null
): PonyAvatar | null {
  const src = raw ?? fallback;
  if (!src || !src.ponyType || !src.coatColor || !src.maneColor) return null;
  return {
    name: src.name ?? 'Pony',
    ponyType: src.ponyType,
    personality: src.personality ?? 'Warm Caregiver',
    coatColor: src.coatColor,
    maneColor: src.maneColor,
    maneAccentColor: src.maneAccentColor ?? src.maneColor,
    eyeColor: src.eyeColor ?? '#7c3aed',
    maneStyle: src.maneStyle ?? 'flowing',
    tailStyle: src.tailStyle ?? 'classic',
    freckles: Boolean(src.freckles),
    blush: Boolean(src.blush),
    marking: src.marking ?? 'none',
    cutieMark: src.cutieMark ?? 'harmony_star',
    accessory: src.accessory ?? 'none',
    outfit: src.outfit ?? 'none',
    cape: src.cape ?? 'none',
    neckwear: src.neckwear ?? 'none',
    ornament: src.ornament ?? 'none',
    mane: src.mane ?? 'none',
    tail: src.tail ?? 'none',
    skin: src.skin ?? 'classic',
    backstory: src.backstory ?? '',
  };
}

interface ChatToggleButtonProps {
  label: string;
  isOpen: boolean;
  unreadCount: number;
  onClick: () => void;
}

export const ChatToggleButton: React.FC<ChatToggleButtonProps> = ({
  label,
  isOpen,
  unreadCount,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-expanded={isOpen}
    className={`relative flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-3 text-xs font-semibold transition ${
      isOpen
        ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
        : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
    }`}
  >
    <MessageCircle className="h-3.5 w-3.5 text-sky-300" />
    <span>{label}</span>
    {unreadCount > 0 && !isOpen && (
      <span
        aria-label={`${unreadCount} unread messages`}
        className="ml-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-md bg-amber-400 px-1 font-mono-num text-[11px] font-bold tabular-nums text-slate-950"
      >
        {unreadCount > 99 ? '99+' : unreadCount}
      </span>
    )}
  </button>
);

interface MultiplayerChatBoxProps {
  variant: 'lobby' | 'arena';
  channelType: ChatChannelType;
  roomCode?: string | null;
  title: string;
  subtitle?: string;
  currentUser: AuthUser | null;
  myAvatar?: PonyAvatar | null;
  messages: ChatMessage[];
  blockedUsers: BlockedChatUser[];
  isOpen: boolean;
  chatError: string | null;
  opponentConnected?: boolean;
  chatConnected?: boolean;
  onClose: () => void;
  onSendMessage: (text: string) => Promise<boolean> | boolean;
  onBlockUser: (userId: string, displayName: string) => Promise<void> | void;
  onUnblockUser: (userId: string) => Promise<void> | void;
  onReportMessage: (msg: ChatMessage, reason: string) => Promise<boolean>;
  onOpenAuth?: (mode: 'login' | 'register') => void;
  onClearError?: () => void;
  onViewProfile?: (userId: string) => void;
}

const MultiplayerChatBoxInner: React.FC<MultiplayerChatBoxProps> = ({
  variant,
  channelType,
  roomCode,
  title,
  subtitle,
  currentUser,
  myAvatar = null,
  messages,
  blockedUsers,
  isOpen,
  chatError,
  opponentConnected = true,
  chatConnected = true,
  onClose,
  onSendMessage,
  onBlockUser,
  onUnblockUser,
  onReportMessage,
  onOpenAuth,
  onClearError,
  onViewProfile,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [showBlockedList, setShowBlockedList] = useState(false);
  const [reportingMsg, setReportingMsg] = useState<ChatMessage | null>(null);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isNearBottomRef = useRef(true);
  const forceScrollNextRef = useRef(true);

  const blockedIdSet = useMemo(() => new Set(blockedUsers.map((u) => u.userId)), [blockedUsers]);
  const visibleMessages = useMemo(
    () => messages.filter((m) => !blockedIdSet.has(m.senderId)),
    [messages, blockedIdSet]
  );

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 64;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setShowJumpToBottom(false);
    }
  };

  const scrollToLatest = (behavior: ScrollBehavior = 'smooth') => {
    listEndRef.current?.scrollIntoView({ behavior, block: 'end' });
    setShowJumpToBottom(false);
    isNearBottomRef.current = true;
  };

  useEffect(() => {
    if (!isOpen) return;
    if (forceScrollNextRef.current || isNearBottomRef.current) {
      forceScrollNextRef.current = false;
      listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      setShowJumpToBottom(false);
    } else if (visibleMessages.length > 0) {
      setShowJumpToBottom(true);
    }
  }, [isOpen, visibleMessages.length]);

  useEffect(() => {
    if (isOpen) {
      forceScrollNextRef.current = true;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!reportNotice) return;
    const timer = window.setTimeout(() => setReportNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [reportNotice]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || sending) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    onClearError?.();
    setSending(true);
    forceScrollNextRef.current = true;
    try {
      const ok = await onSendMessage(trimmed);
      if (ok) {
        setDraft('');
        setShowEmojiBar(false);
      }
    } finally {
      setSending(false);
    }
  };

  const handleReportSubmit = async (reason: string) => {
    if (!reportingMsg || submittingReport) return;
    setSubmittingReport(true);
    try {
      const ok = await onReportMessage(reportingMsg, reason);
      setReportingMsg(null);
      if (ok) {
        setReportNotice('Report submitted privately.');
      }
    } finally {
      setSubmittingReport(false);
    }
  };

  const containerClass =
    variant === 'arena'
      ? 'fixed inset-x-2 top-14 z-40 flex max-h-[min(46dvh,360px)] flex-col overflow-hidden rounded-2xl border border-sky-400/35 bg-[#12102c]/98 shadow-2xl backdrop-blur-md lg:static lg:z-auto lg:h-full lg:max-h-[calc(100vh-11rem)] lg:w-80 lg:shrink-0'
      : 'flex h-[360px] w-full flex-col overflow-hidden rounded-2xl border border-sky-400/30 bg-[#13102d] shadow-xl lg:h-[430px]';

  return (
    <aside aria-label={title} className={containerClass}>
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/65 px-3 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <MessageCircle className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate">{title}</span>
            {channelType === 'match' && roomCode && (
              <>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono-num text-[11px] font-semibold text-amber-300">{roomCode}</span>
              </>
            )}
          </div>
          {subtitle && (
            <div className="truncate text-[10px] text-slate-400">{subtitle}</div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {currentUser && blockedUsers.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBlockedList((v) => !v)}
              className={`min-h-[34px] rounded-lg border px-2 text-[11px] font-medium transition ${
                showBlockedList
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              Muted ({blockedUsers.length})
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Live Match / Connection Status Strip */}
      {(channelType === 'match' || !chatConnected) && (
        <div
          className={`flex items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5 text-[11px] font-medium ${
            !chatConnected
              ? 'bg-amber-950/60 text-amber-200'
              : opponentConnected
                ? 'bg-emerald-950/35 text-emerald-200'
                : 'bg-rose-950/55 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-1.5 truncate">
            {!chatConnected ? (
              <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            ) : opponentConnected ? (
              <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 shrink-0 text-rose-300" />
            )}
            <span className="truncate">
              {!chatConnected
                ? 'Reconnecting live chat...'
                : opponentConnected
                  ? 'Opponent connected'
                  : 'Opponent disconnected — waiting for reconnect'}
            </span>
          </div>
        </div>
      )}

      {/* Unblock Management Drawer */}
      {showBlockedList && currentUser && (
        <div className="border-b border-white/10 bg-slate-950/85 px-3 py-2 space-y-1.5 max-h-36 overflow-y-auto">
          <div className="text-[11px] font-semibold text-amber-200">Muted Players</div>
          {blockedUsers.length === 0 ? (
            <div className="text-[11px] text-slate-400">No muted players.</div>
          ) : (
            blockedUsers.map((bu) => (
              <div
                key={bu.userId}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs"
              >
                <span className="truncate text-slate-200">{bu.displayName}</span>
                <button
                  type="button"
                  onClick={() => void onUnblockUser(bu.userId)}
                  className="flex min-h-[30px] items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <UserCheck className="h-3 w-3" />
                  <span>Unblock</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Body */}
      {!currentUser ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
          <p className="text-xs leading-relaxed text-slate-300">
            Sign in with a Legends of Equestria account to send and read {channelType === 'match' ? 'match' : 'lobby'} chat.
          </p>
          {onOpenAuth && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Sign Up</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Message List */}
          <div className="relative flex-1 min-h-0 flex flex-col">
            <div
              ref={scrollContainerRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2"
            >
              {visibleMessages.length === 0 ? (
                <div className="flex h-full min-h-[110px] items-center justify-center text-center text-xs text-slate-400">
                  {channelType === 'match'
                    ? 'No messages in this duel yet. Wish your opponent a great match!'
                    : 'No lobby messages yet. Say hello to other duelists!'}
                </div>
              ) : (
                visibleMessages.map((msg) => {
                  const isMine = msg.senderId === currentUser.id;
                  const isReportingThis = reportingMsg?.id === msg.id;
                  const avatarCfg = normalizeSpeakerAvatar(msg.senderAvatar, isMine ? myAvatar : null);
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-xl border px-2.5 py-2 text-xs ${
                        isMine
                          ? 'border-sky-400/30 bg-sky-950/40'
                          : 'border-white/10 bg-slate-950/65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-slate-900">
                            {avatarCfg ? (
                              <PonyAvatarSvg avatar={avatarCfg} size={24} />
                            ) : (
                              <span className="font-display text-[11px] font-bold text-amber-200">
                                {msg.senderName[0]?.toUpperCase() || '?'}
                              </span>
                            )}
                          </div>
                          {onViewProfile && !isMine ? (
                            <button
                              type="button"
                              onClick={() => onViewProfile(msg.senderId)}
                              className="truncate font-semibold text-amber-200 hover:underline text-left"
                            >
                              {msg.senderName}
                            </button>
                          ) : (
                            <span className={`truncate font-semibold ${isMine ? 'text-sky-200' : 'text-amber-200'}`}>
                              {msg.senderName}
                            </span>
                          )}
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="shrink-0 font-mono-num text-[10px] tabular-nums text-slate-400">
                            {formatChatTime(msg.createdAt)}
                          </span>
                        </div>

                        {!isMine && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => void onBlockUser(msg.senderId, msg.senderName)}
                              title={`Mute ${msg.senderName}`}
                              className="flex min-h-[26px] items-center gap-1 rounded px-1.5 text-[10px] text-slate-400 hover:bg-white/10 hover:text-amber-200"
                            >
                              <ShieldBan className="h-3 w-3" />
                              <span>Mute</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setReportingMsg(isReportingThis ? null : msg)}
                              title="Report message"
                              className="flex min-h-[26px] items-center gap-1 rounded px-1.5 text-[10px] text-slate-400 hover:bg-white/10 hover:text-rose-300"
                            >
                              <Flag className="h-3 w-3" />
                              <span>Report</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-100">
                        {msg.text}
                      </p>

                      {isReportingThis && (
                        <div className="mt-2 rounded-lg border border-rose-400/35 bg-rose-950/40 p-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-semibold text-rose-200">
                            <span>Report reason (private)</span>
                            <button
                              type="button"
                              onClick={() => setReportingMsg(null)}
                              className="text-slate-300 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {REPORT_REASONS.map((reason) => (
                              <button
                                key={reason}
                                type="button"
                                disabled={submittingReport}
                                onClick={() => void handleReportSubmit(reason)}
                                className="min-h-[30px] rounded-md border border-rose-300/35 bg-rose-500/20 px-2.5 text-[11px] font-medium text-rose-100 hover:bg-rose-500/35 disabled:opacity-50"
                              >
                                {reason}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={listEndRef} />
            </div>

            {showJumpToBottom && (
              <button
                type="button"
                onClick={() => scrollToLatest('smooth')}
                className="absolute bottom-2 right-3 flex min-h-[30px] items-center gap-1 rounded-lg border border-sky-400/50 bg-[#0d1936]/95 px-2.5 text-[11px] font-semibold text-sky-200 shadow-lg hover:bg-sky-500/25"
              >
                <ArrowDown className="h-3 w-3" />
                <span>Latest</span>
              </button>
            )}
          </div>

          {/* Inline feedback notices */}
          {(chatError || reportNotice) && (
            <div className="border-t border-white/10 px-3 py-1.5 text-[11px]">
              {chatError && <div className="text-rose-300">{chatError}</div>}
              {reportNotice && <div className="text-emerald-300">{reportNotice}</div>}
            </div>
          )}

          {/* Quick Emoji Strip */}
          {showEmojiBar && (
            <div className="flex flex-wrap items-center gap-1 border-t border-white/10 bg-slate-950/70 px-2.5 py-1.5">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setDraft((prev) => (prev.length + emoji.length <= 280 ? `${prev}${emoji}` : prev));
                    inputRef.current?.focus();
                  }}
                  className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-sm hover:bg-white/15"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1.5 border-t border-white/10 bg-slate-950/80 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            <button
              type="button"
              onClick={() => setShowEmojiBar((v) => !v)}
              aria-label="Toggle quick emojis"
              className={`flex min-h-[42px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border transition ${
                showEmojiBar
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Smile className="h-4 w-4" />
            </button>

            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (chatError) onClearError?.();
              }}
              maxLength={280}
              placeholder={channelType === 'match' ? 'Message opponent...' : 'Message lobby...'}
              className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-white/15 bg-[#0b0a1c] px-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />

            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </form>
        </>
      )}
    </aside>
  );
};

export const MultiplayerChatBox = React.memo(MultiplayerChatBoxInner);
