import React, { useEffect } from 'react';
import { BookOpen, Bug, LogIn, LogOut, Megaphone, MessageSquareHeart, Play, Share2, Sparkles, UserPlus } from 'lucide-react';
import type { AuthUser } from '../auth/authClient';
import { PWAInstallButton } from '../components/PWAInstallBanner';
import type { PlaytestModalTab } from '../components/PlaytestModal';
import { PLAYTEST_VERSION } from '../data/playtestConfig';
import titleBackdrop from '../assets/images/equestria_title_backdrop_1794718013223.jpg';

export interface TitleFriendInviteBanner {
  inviterName: string;
  inviterLevel?: number;
  inviterOnline?: boolean;
  isVerifiedAccount?: boolean;
}

interface TitleScreenProps {
  hasExistingSave: boolean;
  playerName: string;
  playerLevel: number;
  cardCountLoaded: number;
  authUser?: AuthUser | null;
  googleAccount?: { uid: string; displayName: string; email: string } | null;
  incomingFriendInvite?: TitleFriendInviteBanner | null;
  onStartOrContinue: () => void;
  onNewJourney: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onLogout: () => void;
  onOpenPlaytest?: (tab?: PlaytestModalTab) => void;
  onOpenShareModal?: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasExistingSave,
  playerName,
  playerLevel,
  cardCountLoaded,
  authUser,
  googleAccount,
  incomingFriendInvite,
  onStartOrContinue,
  onNewJourney,
  onOpenAuth,
  onLogout,
  onOpenPlaytest,
  onOpenShareModal,
}) => {
  const signedInLabel = authUser
    ? `${authUser.displayName} (${authUser.identifier})`
    : googleAccount
      ? `${googleAccount.displayName} (${googleAccount.email || 'Google Cloud'})`
      : null;
  const isSignedInAny = Boolean(authUser || googleAccount);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        onStartOrContinue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStartOrContinue]);

  return (
    <div className="relative flex min-h-screen w-full flex-col justify-between overflow-hidden bg-[#0f0d22] text-white">
      {/* Full-viewport atmospheric storybook backdrop */}
      <img
        src={titleBackdrop}
        alt="Equestria valley and crystal citadel"
        className="absolute inset-0 h-full w-full object-cover opacity-55"
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 35%, rgba(25, 20, 61, 0.35) 0%, rgba(15, 13, 34, 0.88) 70%, rgba(10, 8, 24, 0.98) 100%)',
        }}
      />

      {/* Top corner bar */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-8 sm:pt-6">
        <div className="font-mono-num text-xs text-amber-200/90">
          {PLAYTEST_VERSION} · Kayou MLP TCG RPG · {cardCountLoaded} Official Cards
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {signedInLabel ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-emerald-300 font-semibold">{signedInLabel}</span>
              <button
                type="button"
                onClick={onLogout}
                className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Log Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Create Account</span>
              </button>
            </div>
          )}
          {onOpenShareModal && (
            <button
              type="button"
              onClick={onOpenShareModal}
              className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share Game</span>
            </button>
          )}
          <PWAInstallButton />
        </div>
      </header>

      {/* Center Lockup & Primary CTA */}
      <main className="relative z-10 mx-auto flex max-w-2xl flex-col items-center px-5 text-center">
        {/* Bespoke inline SVG crest lockup */}
        <svg viewBox="0 0 120 120" className="animate-float h-24 w-24 sm:h-28 sm:w-28" aria-hidden="true">
          <defs>
            <linearGradient id="crestGold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
          </defs>
          <circle cx="60" cy="60" r="52" fill="#151232" fillOpacity="0.85" stroke="url(#crestGold)" strokeWidth="2.5" />
          <polygon
            points="60,16 70,44 99,44 75,61 84,89 60,72 36,89 45,61 21,44 50,44"
            fill="url(#crestGold)"
            opacity="0.92"
          />
          <circle cx="60" cy="56" r="10" fill="#151232" stroke="#fde047" strokeWidth="2" />
          <polygon points="60,48 66,56 60,64 54,56" fill="#38bdf8" />
        </svg>

        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.28em] text-amber-300">
          My Little Pony · Collectible Card Adventure
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold tracking-tight text-white drop-shadow-lg sm:text-6xl">
          Legends of Equestria
        </h1>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-200/90 sm:text-base">
          Create your pony, journey from Ponyville to the Crystal Empire, build legal 70-card Kayou decks, and master the Force of Harmony.
        </p>

        {incomingFriendInvite && (
          <div className="mt-5 w-full max-w-md rounded-2xl border border-emerald-400/45 bg-emerald-950/60 px-4 py-3 text-left shadow-xl backdrop-blur">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-emerald-200">
                {incomingFriendInvite.inviterName} invited you to play!
              </div>
              {incomingFriendInvite.inviterLevel && (
                <span className="font-mono-num text-[11px] font-semibold text-amber-200">
                  Lv.{incomingFriendInvite.inviterLevel}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-200 leading-relaxed">
              {isSignedInAny ? (
                <>
                  Continue into Equestria to add{' '}
                  <span className="font-semibold text-white">{incomingFriendInvite.inviterName}</span> as a friend and duel online.
                </>
              ) : (
                <>
                  Jump right in as a guest with a free starter deck or sign in to add{' '}
                  <span className="font-semibold text-white">{incomingFriendInvite.inviterName}</span> as a friend and duel online.
                </>
              )}
            </p>
          </div>
        )}

        <div className="mt-7 flex w-full max-w-sm flex-col gap-3">
          <button
            type="button"
            onClick={onStartOrContinue}
            className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-rose-400 px-6 py-3.5 text-base font-bold text-slate-950 shadow-xl shadow-amber-500/25 transition hover:brightness-105 active:scale-[0.98]"
          >
            <Play className="h-5 w-5 fill-slate-950" />
            <span>
              {hasExistingSave
                ? `Continue Journey (${playerName} · Lv.${playerLevel})`
                : 'Enter Equestria'}
            </span>
          </button>

          {!isSignedInAny && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 text-xs font-semibold text-white transition hover:bg-white/10"
              >
                <LogIn className="h-4 w-4 text-sky-300" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
              >
                <UserPlus className="h-4 w-4 text-amber-300" />
                <span>Create Account</span>
              </button>
            </div>
          )}

          {hasExistingSave && (
            <button
              type="button"
              onClick={onNewJourney}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/10"
            >
              <Sparkles className="h-4 w-4 text-amber-300" />
              <span>Start Fresh Pony Profile</span>
            </button>
          )}
        </div>
      </main>

      {/* Bottom clean single control-hint line + playtest quick links */}
      <footer className="relative z-10 space-y-2 px-4 pb-6 text-center">
        <div className="inline-flex items-center gap-2 text-xs text-slate-300/80">
          <BookOpen className="h-3.5 w-3.5 text-amber-300" />
          <span>
            {authUser
              ? `Account Synced (${authUser.displayName}) · Official Kayou Rules Engine`
              : googleAccount
                ? `Google Cloud Sync Active (${googleAccount.displayName}) · Official Kayou Rules Engine`
                : 'Guest Play Enabled · Optional Account Sync'}
          </span>
        </div>
        {onOpenPlaytest && (
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-300">
            <button
              type="button"
              onClick={() => onOpenPlaytest('updates')}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-amber-200 hover:text-amber-100 hover:underline"
            >
              <Megaphone className="h-3.5 w-3.5" />
              <span>Playtest Updates</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPlaytest('bug')}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-slate-300 hover:text-white hover:underline"
            >
              <Bug className="h-3.5 w-3.5" />
              <span>Report Bug</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPlaytest('feedback')}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-slate-300 hover:text-white hover:underline"
            >
              <MessageSquareHeart className="h-3.5 w-3.5" />
              <span>Feedback</span>
            </button>
          </div>
        )}
      </footer>
    </div>
  );
};
