import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, HelpCircle, LogIn, UserPlus, X } from 'lucide-react';
import { AuthUser, loginAccount, loginWithFirebaseToken, registerAccount } from '../auth/authClient';
import { useFirebase } from '../firebase/FirebaseContext';
import type { PlayerSaveState } from '../types/rpg';

interface AuthModalProps {
  initialMode?: 'login' | 'register';
  currentGuestSave: PlayerSaveState | null;
  onSuccess: (result: { user: AuthUser; save: PlayerSaveState | null; keepGuestProgress: boolean }) => void;
  onGoogleSuccess?: (result: {
    uid: string;
    displayName: string;
    email: string;
    cloudSave: PlayerSaveState | null;
    serverUser?: AuthUser | null;
    serverSave?: PlayerSaveState | null;
    keepGuestProgress: boolean;
  }) => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  initialMode = 'login',
  currentGuestSave,
  onSuccess,
  onGoogleSuccess,
  onClose,
}) => {
  const { signInWithGoogle, loadSaveFromFirestore } = useFirebase();
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [showRecoveryHelp, setShowRecoveryHelp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [displayName, setDisplayName] = useState(currentGuestSave?.avatar.name ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [keepGuestProgress, setKeepGuestProgress] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBusy = submitting || googleSubmitting;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isBusy, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError(null);

    const cleanId = identifier.trim();
    if (mode === 'register') {
      if (cleanId.length < 3 || cleanId.length > 100 || /\s/.test(cleanId)) {
        setError('Enter an email or username (3–100 characters, no spaces).');
        return;
      }
      const cleanDisplay = displayName.trim();
      if (cleanDisplay.length < 2 || cleanDisplay.length > 40) {
        setError('Enter a pony/display name between 2 and 40 characters.');
        return;
      }
      if (password.length < 6 || password.length > 128) {
        setError('Password must be between 6 and 128 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await registerAccount({
          identifier: cleanId,
          displayName: cleanDisplay,
          password,
          initialSave: keepGuestProgress ? currentGuestSave : null,
        });
        onSuccess({ user: res.user, save: res.save, keepGuestProgress });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create account.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!cleanId || !password) {
      setError('Enter your email/username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginAccount({
        identifier: cleanId,
        password,
      });
      onSuccess({ user: res.user, save: res.save, keepGuestProgress: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isBusy) return;
    setError(null);
    setGoogleSubmitting(true);
    try {
      const user = await signInWithGoogle();
      const shouldKeepGuest = mode === 'register' ? keepGuestProgress : false;
      let cloudSave: PlayerSaveState | null = null;
      try {
        cloudSave = await loadSaveFromFirestore(user);
      } catch {
        cloudSave = null;
      }

      // Immediately bridge Firebase Auth into a full server session (HttpOnly cookie + AuthUser)
      // so Friends, Chat, Ranked ELO, Tournaments, Invites & Notifications work right away.
      let serverUser: AuthUser | null = null;
      let serverSave: PlayerSaveState | null = null;
      try {
        const idToken = await user.getIdToken();
        const bridged = await loginWithFirebaseToken({
          idToken,
          initialSave: cloudSave ?? (shouldKeepGuest ? currentGuestSave : null),
        });
        serverUser = bridged.user;
        serverSave = bridged.save;
      } catch {
        // App.tsx also runs an automatic session bridge retry if this initial exchange fails transiently
      }

      if (onGoogleSuccess) {
        onGoogleSuccess({
          uid: user.uid,
          displayName: serverUser?.displayName || user.displayName || user.email?.split('@')[0] || 'Equestria Archivist',
          email: user.email || '',
          cloudSave,
          serverUser,
          serverSave,
          keepGuestProgress: shouldKeepGuest,
        });
      } else {
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        setError(msg);
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-amber-300/30 bg-[#14112e] p-5 text-slate-100 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 id="auth-modal-title" className="font-display text-xl font-bold text-white">
              {mode === 'login' ? 'Sign In to Account' : 'Create Equestria Account'}
            </h2>
            <p className="text-xs text-slate-300">
              {mode === 'login'
                ? 'Load your saved decks, imported lists, and adventure progress.'
                : 'Save your imported decks, card collection, and campaign progress.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-white/15 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40"
            aria-label="Close authentication modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950/80 p-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setMode('login');
              setShowRecoveryHelp(false);
              setError(null);
            }}
            className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition disabled:opacity-50 ${
              mode === 'login' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setMode('register');
              setShowRecoveryHelp(false);
              setError(null);
            }}
            className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition disabled:opacity-50 ${
              mode === 'register' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Create Account</span>
          </button>
        </div>

        {/* Firebase Google Sign-In */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleGoogleSignIn()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/20 bg-white px-4 text-sm font-bold text-slate-900 shadow-sm transition hover:bg-slate-100 disabled:opacity-60"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.1A12 12 0 0 0 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.28A7.18 7.18 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28a12 12 0 0 0 0 10.76l4-3.1Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1c.95-2.85 3.6-4.95 6.72-4.95Z"
              />
            </svg>
            <span>{googleSubmitting ? 'Connecting to Google...' : 'Continue with Google (Cloud Save)'}</span>
          </button>
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-400">
            <span className="h-px flex-1 bg-white/10" />
            <span>or use Equestria account (Saves + Friends &amp; Chat)</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div>
            <label className="block text-xs font-semibold text-slate-200 mb-1" htmlFor="auth-identifier">
              Email or Username
            </label>
            <input
              id="auth-identifier"
              type="text"
              autoComplete="username"
              disabled={isBusy}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="twilight@equestria.net or starlight"
              className="min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white focus:border-amber-400 focus:outline-none disabled:opacity-60"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-semibold text-slate-200 mb-1" htmlFor="auth-displayname">
                Pony / Display Name
              </label>
              <input
                id="auth-displayname"
                type="text"
                disabled={isBusy}
                maxLength={40}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Starlight Breeze"
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white focus:border-amber-400 focus:outline-none disabled:opacity-60"
              />
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-200" htmlFor="auth-password">
                Password
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => setShowRecoveryHelp((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 hover:underline"
                >
                  <HelpCircle className="h-3 w-3" />
                  <span>Forgot password?</span>
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                disabled={isBusy}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 pl-3 pr-10 text-xs text-white focus:border-amber-400 focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mode === 'login' && showRecoveryHelp && (
            <div className="rounded-xl border border-sky-400/30 bg-sky-950/40 p-3 text-[11px] leading-relaxed text-slate-200 space-y-1.5">
              <div className="font-semibold text-sky-200">Account &amp; Password Recovery</div>
              <p>
                • <strong>Google Sign-In accounts</strong> recover passwords directly through{' '}
                <a
                  href="https://accounts.google.com/signin/recovery"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-300 underline hover:text-amber-200"
                >
                  Google Account Recovery
                </a>
                .
              </p>
              <p>
                • <strong>Equestria local accounts</strong> do not have automated email reset configured on this server. If you are already signed in on another device, open <strong>Profile &amp; Settings → Change Password</strong> or export a JSON save backup.
              </p>
            </div>
          )}

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1" htmlFor="auth-confirm">
                  Confirm Password
                </label>
                <input
                  id="auth-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={isBusy}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white focus:border-amber-400 focus:outline-none disabled:opacity-60"
                />
              </div>

              {currentGuestSave && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    disabled={isBusy}
                    checked={keepGuestProgress}
                    onChange={(e) => setKeepGuestProgress(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  <span>
                    Import my current guest decks ({currentGuestSave.decks.length}) &amp; progress into this account
                  </span>
                </label>
              )}
            </>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="min-h-[46px] w-full rounded-xl bg-amber-500 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
          >
            {submitting
              ? mode === 'login'
                ? 'Signing In...'
                : 'Creating Account...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
};
