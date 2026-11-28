import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bug,
  Check,
  Cloud,
  CloudOff,
  Coins,
  Copy,
  Crown,
  Download,
  Edit3,
  Eye,
  FlaskConical,
  FolderHeart,
  ImagePlus,
  LayoutGrid,
  Lock,
  LogIn,
  LogOut,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Upload,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import type { PlaytestModalTab } from '../components/PlaytestModal';
import { PLAYTEST_VERSION } from '../data/playtestConfig';
import type { AuthUser } from '../auth/authClient';
import { CardSleeveArt } from '../components/CardSleeveArt';
import { CardThumbnail } from '../components/CardThumbnail';
import { CosmeticThumbnailSvg } from '../components/cosmetics/CosmeticVectorLayers';
import { EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { PonyAvatarSvg } from '../components/PonyAvatarSvg';
import { cardDB } from '../data/cards/cardDatabase';
import { EQUESTRIA_NPCS } from '../data/characters/npcs';
import {
  COSMETIC_CATALOG,
  COSMETIC_COLLECTIONS,
  getCollectionProgress,
  getCollectionSpec,
  getCosmeticsBySlot,
  getSkinSpec,
  isCosmeticUnlockedInList,
  isCosmeticVisibleToPlayer,
  SKIN_CATALOG,
} from '../data/cosmetics/cosmeticCatalog';
import {
  getPlaymatSpec,
  PLAYMAT_CATALOG,
  resolveEffectivePlaymatId,
} from '../data/cosmetics/playmatCatalog';
import { getSleeveSpec, SLEEVE_CATALOG } from '../data/cosmetics/sleeveCatalog';
import { subscribeCmsRuntime } from '../game/cmsRuntimeRegistry';
import { getCloudSyncStatus } from '../storage/saveManager';
import { CardImageOverride } from '../types/card';
import {
  AccessoryId,
  CapeId,
  CosmeticSlot,
  ManeCosmeticId,
  NeckwearId,
  OrnamentId,
  OutfitId,
  PlayerSaveState,
  PonyAvatar,
  PonySkinId,
  SavedOutfit,
  TailCosmeticId,
} from '../types/rpg';

interface ProfileSettingsScreenProps {
  save: PlayerSaveState;
  customImages?: Record<string, CardImageOverride>;
  authUser?: AuthUser | null;
  googleAccount?: { uid: string; displayName: string; email: string; emailVerified: boolean } | null;
  accountSyncState?: 'idle' | 'saving' | 'synced' | 'error';
  cloudError?: string | null;
  onEditCharacter: (initialTab?: 'appearance' | 'wardrobe' | 'outfits') => void;
  onUpdateAvatar: (avatar: PonyAvatar) => void;
  onUpdateSettings: (settings: PlayerSaveState['settings']) => void;
  onSelectSleeve: (sleeveId: string) => void;
  onOpenSleeveWorkshop?: (mode?: 'sleeves' | 'playmats') => void;
  onPurchaseCosmetic?: (cosmeticId: string) => Promise<boolean> | boolean | void;
  onApplyOutfitPreset?: (preset: SavedOutfit) => void;
  onImportSaveJson: (jsonText: string) => string | null;
  onResetSave: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onLogout: () => void;
  onManualSync: () => Promise<boolean>;
  onReconnectOnlineSession?: () => Promise<boolean>;
  onUpdateAccountProfile?: (displayName: string, avatar: PonyAvatar) => Promise<{ ok: boolean; error?: string }>;
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenSelfProfile?: (tab?: 'overview' | 'customize' | 'privacy') => void;
  onOpenPlaytest?: (tab?: PlaytestModalTab) => void;
  developerMode?: boolean;
  onOpenDeveloperCentre?: () => void;
  onOpenDeveloperImporter?: () => void;
  onOpenDeveloperEffectLab?: () => void;
  onOpenDeveloperStability?: () => void;
  onUnlockDeveloperMode?: () => void;
  onLockDeveloperMode?: () => void;
}

export const ProfileSettingsScreen: React.FC<ProfileSettingsScreenProps> = ({
  save,
  customImages,
  authUser,
  googleAccount,
  accountSyncState = 'idle',
  cloudError = null,
  onEditCharacter,
  onUpdateAvatar,
  onUpdateSettings,
  onSelectSleeve,
  onOpenSleeveWorkshop,
  onPurchaseCosmetic,
  onApplyOutfitPreset,
  onImportSaveJson,
  onResetSave,
  onOpenAuth,
  onLogout,
  onManualSync,
  onReconnectOnlineSession,
  onUpdateAccountProfile,
  onChangePassword,
  onOpenSelfProfile,
  onOpenPlaytest,
  developerMode = false,
  onOpenDeveloperCentre,
  onOpenDeveloperImporter,
  onOpenDeveloperEffectLab,
  onOpenDeveloperStability,
  onUnlockDeveloperMode,
  onLockDeveloperMode,
}) => {
  const cloudStatus = getCloudSyncStatus(authUser, googleAccount);
  const isSignedInAny = Boolean(authUser || googleAccount);
  const [wardrobeTab, setWardrobeTab] = useState<CosmeticSlot>('outfit');
  const [wardrobeSearch, setWardrobeSearch] = useState('');
  const [wardrobeOwnershipFilter, setWardrobeOwnershipFilter] = useState<'all' | 'owned' | 'locked'>('all');
  const [cmsTick, setCmsTick] = useState(0);
  useEffect(() => subscribeCmsRuntime(() => setCmsTick((t) => t + 1)), []);
  const [previewLockedItemId, setPreviewLockedItemId] = useState<{ slot: CosmeticSlot; id: string } | null>(null);
  const [purchasingId, setPurchasingId] = useState<string | null>(null);
  const [backupText, setBackupText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [syncMsg, setSyncMsg] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState(authUser?.displayName ?? save.avatar.name);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPasswordDraft, setCurrentPasswordDraft] = useState('');
  const [newPasswordDraft, setNewPasswordDraft] = useState('');
  const [confirmNewPasswordDraft, setConfirmNewPasswordDraft] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [secretTapState, setSecretTapState] = useState<{ count: number; lastAt: number }>({
    count: 0,
    lastAt: 0,
  });

  useEffect(() => {
    setDisplayNameDraft(authUser?.displayName ?? save.avatar.name);
  }, [authUser?.id, authUser?.displayName, save.avatar.name]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangePassword || passwordSaving) return;
    setPasswordFeedback(null);
    if (!currentPasswordDraft) {
      setPasswordFeedback({ ok: false, text: 'Enter your current password.' });
      return;
    }
    if (newPasswordDraft.length < 6 || newPasswordDraft.length > 128) {
      setPasswordFeedback({ ok: false, text: 'New password must be between 6 and 128 characters.' });
      return;
    }
    if (newPasswordDraft !== confirmNewPasswordDraft) {
      setPasswordFeedback({ ok: false, text: 'New passwords do not match.' });
      return;
    }
    if (newPasswordDraft === currentPasswordDraft) {
      setPasswordFeedback({ ok: false, text: 'New password must be different from your current password.' });
      return;
    }
    setPasswordSaving(true);
    const res = await onChangePassword(currentPasswordDraft, newPasswordDraft);
    setPasswordSaving(false);
    if (res.ok) {
      setCurrentPasswordDraft('');
      setNewPasswordDraft('');
      setConfirmNewPasswordDraft('');
      setPasswordFeedback({
        ok: true,
        text: 'Password updated and other sessions revoked for security.',
      });
    } else {
      setPasswordFeedback({ ok: false, text: res.error ?? 'Could not update password.' });
    }
  };

  const handleVersionTapUnlock = () => {
    if (developerMode || !onUnlockDeveloperMode) return;
    const now = Date.now();
    const withinWindow = now - secretTapState.lastAt < 2500;
    const nextCount = withinWindow ? secretTapState.count + 1 : 1;
    if (nextCount >= 5) {
      setSecretTapState({ count: 0, lastAt: 0 });
      onUnlockDeveloperMode();
    } else {
      setSecretTapState({ count: nextCount, lastAt: now });
    }
  };

  const handleCopyId = async () => {
    if (!authUser) return;
    try {
      await navigator.clipboard?.writeText(authUser.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSaveProfileName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayNameDraft.trim();
    if (trimmed.length < 2 || trimmed.length > 24) {
      setProfileFeedback({ ok: false, text: 'Display name must be between 2 and 24 characters.' });
      return;
    }
    const updatedAvatar = { ...save.avatar, name: trimmed };
    onUpdateAvatar(updatedAvatar);
    if (!authUser || !onUpdateAccountProfile) {
      setProfileFeedback({ ok: true, text: 'Updated your pony name locally.' });
      return;
    }
    setProfileSaving(true);
    setProfileFeedback(null);
    const res = await onUpdateAccountProfile(trimmed, updatedAvatar);
    setProfileSaving(false);
    setProfileFeedback(
      res.ok
        ? { ok: true, text: 'Display name & pony avatar saved to your account.' }
        : { ok: false, text: res.error ?? 'Could not save account profile.' }
    );
  };

  void cmsTick;
  const unlockableTotal =
    COSMETIC_CATALOG.filter((c) => !c.starterFree && isCosmeticVisibleToPlayer(c, save.unlockedCosmetics, save.avatar[c.slot])).length +
    SKIN_CATALOG.filter((s) => !s.starterFree && isCosmeticVisibleToPlayer(s, save.unlockedCosmetics, save.avatar.skin)).length;
  const unlockableEarned =
    COSMETIC_CATALOG.filter((c) => !c.starterFree && save.unlockedCosmetics.includes(c.id)).length +
    SKIN_CATALOG.filter((s) => !s.starterFree && save.unlockedCosmetics.includes(s.id)).length;
  const completedCollectionsCount = COSMETIC_COLLECTIONS.filter(
    (col) => getCollectionProgress(col.id, save.unlockedCosmetics).complete
  ).length;

  const isUnlocked = (id: string) => isCosmeticUnlockedInList(save.unlockedCosmetics, id);
  const wardrobeQuery = wardrobeSearch.trim().toLowerCase();
  const activeCosmetics =
    wardrobeTab === 'skin'
      ? []
      : getCosmeticsBySlot(wardrobeTab).filter((item) => {
          const equippedVal = save.avatar[wardrobeTab] ?? 'none';
          if (!isCosmeticVisibleToPlayer(item, save.unlockedCosmetics, equippedVal)) return false;
          const unlocked = isUnlocked(item.id);
          if (wardrobeOwnershipFilter === 'owned' && !unlocked) return false;
          if (wardrobeOwnershipFilter === 'locked' && unlocked) return false;
          if (
            wardrobeQuery &&
            !item.label.toLowerCase().includes(wardrobeQuery) &&
            !item.category.toLowerCase().includes(wardrobeQuery) &&
            !item.description.toLowerCase().includes(wardrobeQuery)
          ) {
            return false;
          }
          return true;
        });

  const visibleSkins = SKIN_CATALOG.filter((skinItem) => {
    if (!isCosmeticVisibleToPlayer(skinItem, save.unlockedCosmetics, save.avatar.skin)) return false;
    const unlocked = isUnlocked(skinItem.id);
    if (wardrobeOwnershipFilter === 'owned' && !unlocked) return false;
    if (wardrobeOwnershipFilter === 'locked' && unlocked) return false;
    if (
      wardrobeQuery &&
      !skinItem.label.toLowerCase().includes(wardrobeQuery) &&
      !skinItem.description.toLowerCase().includes(wardrobeQuery)
    ) {
      return false;
    }
    return true;
  });

  const activePlaymatSpec = getPlaymatSpec(resolveEffectivePlaymatId(save.activePlaymatId, save));

  const previewAvatar: PonyAvatar = previewLockedItemId
    ? {
        ...save.avatar,
        [previewLockedItemId.slot]: previewLockedItemId.id,
      }
    : save.avatar;
  const activeSkinSpec = getSkinSpec(previewAvatar.skin ?? 'classic');

  const equipSlotValue = (slot: CosmeticSlot, id: string) => {
    setPreviewLockedItemId(null);
    if (slot === 'outfit') {
      onUpdateAvatar({ ...save.avatar, outfit: id as OutfitId });
    } else if (slot === 'accessory') {
      onUpdateAvatar({ ...save.avatar, accessory: id as AccessoryId });
    } else if (slot === 'mane') {
      onUpdateAvatar({ ...save.avatar, mane: id as ManeCosmeticId });
    } else if (slot === 'tail') {
      onUpdateAvatar({ ...save.avatar, tail: id as TailCosmeticId });
    } else if (slot === 'cape') {
      onUpdateAvatar({ ...save.avatar, cape: id as CapeId });
    } else if (slot === 'neckwear') {
      onUpdateAvatar({ ...save.avatar, neckwear: id as NeckwearId });
    } else if (slot === 'ornament') {
      onUpdateAvatar({ ...save.avatar, ornament: id as OrnamentId });
    } else if (slot === 'skin') {
      onUpdateAvatar({ ...save.avatar, skin: id as PonySkinId });
    }
  };

  const handleBuyItem = async (id: string) => {
    if (!onPurchaseCosmetic || purchasingId) return;
    setPurchasingId(id);
    try {
      const ok = await onPurchaseCosmetic(id);
      if (ok !== false) {
        setPreviewLockedItemId(null);
      }
    } finally {
      setPurchasingId(null);
    }
  };

  const exportSaveFile = () => {
    const data = JSON.stringify(save, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `legends-of-equestria-save-${save.avatar.name.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <EquestriaScreenBanner
        eyebrow="Canterlot Royal Registry"
        title="Profile, Cosmetics & Settings"
        subtitle="Manage your pony profile, account sign-in, saved decks sync, card sleeves, audio options, and backups."
        variant="sky"
        compact
        rightSlot={
          onOpenPlaytest ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenPlaytest('updates')}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300/30 bg-[#120b2c]/80 px-3 text-xs font-semibold text-amber-200 hover:bg-white/10"
              >
                <Megaphone className="h-3.5 w-3.5" />
                <span>{PLAYTEST_VERSION}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPlaytest('bug')}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-300/25 bg-[#120b2c]/80 px-3 text-xs font-semibold text-amber-50 hover:bg-white/10"
              >
                <Bug className="h-3.5 w-3.5 text-rose-300" />
                <span>Report Bug / Feedback</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Profile Header + Account Sync Status */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="equestria-panel-royal flex items-center justify-between gap-4 rounded-2xl p-4">
          <div className="flex items-center gap-4">
            <PonyAvatarSvg avatar={save.avatar} size={88} />
            <div>
              <h2 className="font-display text-xl font-bold text-white">{save.avatar.name}</h2>
              <div className="text-xs text-amber-300">
                Level {save.level} {save.avatar.ponyType} · {save.avatar.personality}
              </div>
              <div className="mt-1 font-mono-num text-xs text-slate-300">
                Matches: {save.stats.matchesWon}W / {save.stats.matchesPlayed}P · Decks: {save.decks.length}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onEditCharacter('appearance')}
              className="flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <Edit3 className="h-4 w-4" />
              <span>Edit Pony</span>
            </button>
            {onOpenSelfProfile && (
              <button
                type="button"
                onClick={() => onOpenSelfProfile('customize')}
                className="flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Crown className="h-4 w-4" />
                <span>Customize Banner</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-[#171436] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              {isSignedInAny ? (
                <Cloud className="h-4 w-4 text-emerald-400" />
              ) : (
                <CloudOff className="h-4 w-4 text-amber-300" />
              )}
              <span>Account &amp; Save Sync</span>
            </div>
            <span
              className={`text-xs font-semibold ${
                isSignedInAny
                  ? accountSyncState === 'error'
                    ? 'text-rose-300'
                    : 'text-emerald-300'
                  : 'text-amber-300'
              }`}
            >
              {isSignedInAny
                ? accountSyncState === 'saving'
                  ? 'Saving to Cloud...'
                  : accountSyncState === 'error'
                    ? 'Sync Error — Click Sync Now'
                    : cloudStatus.label
                : cloudStatus.label}
            </span>
          </div>

          {authUser ? (
            <div className="space-y-2.5 rounded-xl border border-emerald-400/25 bg-slate-950/75 p-3 text-xs text-slate-300">
              <div>
                Signed in as <span className="font-bold text-white">{authUser.displayName}</span>{' '}
                <span className="text-slate-400">({authUser.identifier})</span>. Your decks, collection, skins, friends, and social profile sync to your account.
                {googleAccount && (
                  <span className="block mt-1 text-emerald-300">
                    Google Cloud Backup also connected ({googleAccount.email || googleAccount.displayName}).
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0d1226] px-2.5 py-2">
                <span className="truncate font-mono-num text-[11px] text-slate-300">
                  Public ID: <strong className="text-sky-200">{authUser.id}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  className="flex min-h-[30px] items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                >
                  {copiedId ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
                </button>
              </div>

              <form onSubmit={(e) => void handleSaveProfileName(e)} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={displayNameDraft}
                  onChange={(e) => setDisplayNameDraft(e.target.value)}
                  maxLength={24}
                  placeholder="Display Name (2-24 chars)"
                  aria-label="Account Display Name"
                  className="min-h-[38px] flex-1 rounded-lg border border-white/15 bg-[#090d1b] px-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{profileSaving ? 'Saving...' : 'Save Name'}</span>
                </button>
              </form>
              {profileFeedback && (
                <div className={`text-[11px] font-medium ${profileFeedback.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {profileFeedback.text}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={async () => {
                    setSyncing(true);
                    const ok = await onManualSync();
                    setSyncing(false);
                    setSyncMsg(ok ? 'Account synced just now.' : 'Sync failed — try again.');
                  }}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
                </button>
                {onChangePassword && authUser.authProvider !== 'firebase' && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangePassword((v) => !v);
                      setPasswordFeedback(null);
                    }}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>{showChangePassword ? 'Hide Password Form' : 'Change Password'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Log Out</span>
                </button>
              </div>
              {showChangePassword && onChangePassword && authUser.authProvider !== 'firebase' && (
                <form
                  onSubmit={(e) => void handlePasswordSubmit(e)}
                  className="space-y-2 rounded-lg border border-amber-400/25 bg-[#090d1b] p-3"
                >
                  <div className="text-[11px] font-semibold text-amber-200">Update Account Password</div>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={currentPasswordDraft}
                    onChange={(e) => setCurrentPasswordDraft(e.target.value)}
                    placeholder="Current password"
                    aria-label="Current password"
                    className="min-h-[36px] w-full rounded-lg border border-white/15 bg-slate-950 px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={newPasswordDraft}
                      onChange={(e) => setNewPasswordDraft(e.target.value)}
                      placeholder="New password (6+ chars)"
                      aria-label="New password"
                      className="min-h-[36px] w-full rounded-lg border border-white/15 bg-slate-950 px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={confirmNewPasswordDraft}
                      onChange={(e) => setConfirmNewPasswordDraft(e.target.value)}
                      placeholder="Confirm new password"
                      aria-label="Confirm new password"
                      className="min-h-[36px] w-full rounded-lg border border-white/15 bg-slate-950 px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  {passwordFeedback && (
                    <div
                      className={`text-[11px] font-medium ${
                        passwordFeedback.ok ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {passwordFeedback.text}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={passwordSaving}
                    className="min-h-[34px] rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {passwordSaving ? 'Updating...' : 'Save New Password'}
                  </button>
                </form>
              )}
              {syncMsg && <div className="text-[11px] text-emerald-300">{syncMsg}</div>}
            </div>
          ) : googleAccount ? (
            <div className="space-y-2.5 rounded-xl border border-emerald-400/25 bg-slate-950/75 p-3 text-xs text-slate-300">
              <div>
                Signed in with Google as <span className="font-bold text-white">{googleAccount.displayName}</span>{' '}
                {googleAccount.email && <span className="text-slate-400">({googleAccount.email})</span>}. Your decks, collection, quests, and avatar progress automatically sync to Firebase Cloud Firestore.
              </div>
              {!googleAccount.emailVerified && (
                <div className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-200">
                  Your Google email is not verified — cloud saves require a verified email address.
                </div>
              )}
              {cloudError && (
                <div className="rounded-lg border border-rose-400/35 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200">
                  Cloud Sync Notice: {cloudError}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={async () => {
                    setSyncing(true);
                    const ok = await onManualSync();
                    setSyncing(false);
                    setSyncMsg(ok ? 'Google Cloud Save synced just now.' : 'Cloud sync failed — try again.');
                  }}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'Syncing...' : 'Sync to Cloud Now'}</span>
                </button>
                {onReconnectOnlineSession && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={async () => {
                      setSyncing(true);
                      const ok = await onReconnectOnlineSession();
                      setSyncing(false);
                      setSyncMsg(
                        ok
                          ? 'Online Friends, Chat & Ranked session connected!'
                          : 'Could not reach the multiplayer server — try again shortly.'
                      );
                    }}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    <span>Connect Online Features</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
              {syncMsg && <div className="text-[11px] text-emerald-300">{syncMsg}</div>}
            </div>
          ) : (
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-slate-950/75 p-3 text-xs text-slate-300">
              <p className="text-[11px] text-slate-300">
                Sign in with Google Cloud Save or create an Equestria account to save your imported decks, collection, and campaign progress across sessions and devices.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-4 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Create Account</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Customizable Profile Wardrobe: 6-Layer Dresses, Accessories, Capes, Jewelry, Ornaments & Skins */}
      <section className="rounded-2xl border border-amber-300/25 bg-[#171436] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <Crown className="h-4 w-4 text-amber-300" />
              <span>Customizable Profile Wardrobe</span>
            </div>
            <p className="text-xs text-slate-300">
              {unlockableEarned} / {unlockableTotal} Unlockables · {completedCollectionsCount} / {COSMETIC_COLLECTIONS.length} Collections Complete ·{' '}
              <span className="font-mono-num text-amber-300">{save.bits} Bits</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEditCharacter('wardrobe')}
              className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>Full Wardrobe Studio</span>
            </button>
            <button
              type="button"
              onClick={() => onEditCharacter('outfits')}
              className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <FolderHeart className="h-3.5 w-3.5 text-rose-300" />
              <span>Saved Outfits ({(save.savedOutfits ?? []).length})</span>
            </button>
          </div>
        </div>

        {/* Saved Outfits Quick-Switch Bar */}
        {(save.savedOutfits ?? []).length > 0 && onApplyOutfitPreset && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2">
            <span className="text-[11px] font-semibold text-slate-400">Saved Looks:</span>
            {(save.savedOutfits ?? []).map((preset) => {
              const isCurrent = save.activeSavedOutfitId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setPreviewLockedItemId(null);
                    onApplyOutfitPreset(preset);
                  }}
                  className={`min-h-[32px] whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                    isCurrent
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:border-amber-300/40'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>
        )}

        {/* 6 Cosmetic Slot Tabs + Search & Ownership Filter */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-950 p-1.5">
            {(
              [
                { id: 'outfit', label: 'Dresses & Outfits' },
                { id: 'accessory', label: 'Hats & Tiaras' },
                { id: 'mane', label: 'Manes' },
                { id: 'tail', label: 'Tails' },
                { id: 'cape', label: 'Capes & Shawls' },
                { id: 'neckwear', label: 'Scarves & Jewelry' },
                { id: 'ornament', label: 'Ornaments' },
                { id: 'skin', label: 'Coat Skins' },
              ] as Array<{ id: CosmeticSlot; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setWardrobeTab(tab.id)}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                  wardrobeTab === tab.id ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[160px] flex-1 sm:w-48 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={wardrobeSearch}
                onChange={(e) => setWardrobeSearch(e.target.value)}
                placeholder="Search cosmetics..."
                aria-label="Search wardrobe cosmetics"
                className="min-h-[36px] w-full rounded-lg border border-white/10 bg-slate-950 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div className="flex items-center rounded-lg border border-white/10 bg-slate-950 p-0.5 text-[11px] font-semibold">
              {(['all', 'owned', 'locked'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setWardrobeOwnershipFilter(f)}
                  className={`min-h-[30px] rounded-md px-2.5 capitalize transition ${
                    wardrobeOwnershipFilter === f ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[248px_1fr]">
          <div className="flex flex-col items-center justify-between rounded-xl border border-white/10 bg-slate-950/75 p-4 text-center">
            <div className="w-full">
              <div className="mx-auto flex justify-center">
                <PonyAvatarSvg avatar={previewAvatar} size={150} />
              </div>
              <div className="mt-2 font-display text-base font-bold text-white">{save.avatar.name}</div>
              <div className="text-[11px] text-amber-300">
                {save.explorerCompleted ? 'Grand Explorer Champion' : `Explorer Chapter ${save.campaignChapter}/5`}
              </div>
              {activeSkinSpec && (
                <div className="mt-1 text-[11px] font-semibold text-sky-300">
                  {activeSkinSpec.rarity} Skin: {activeSkinSpec.label}
                </div>
              )}
              {previewLockedItemId && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1.5 text-[11px] text-sky-200">
                  <span className="flex items-center gap-1 truncate">
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Previewing locked look</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewLockedItemId(null)}
                    className="shrink-0 font-bold text-white hover:underline"
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>

            {/* Active Slot Quick Clear */}
            <div className="mt-3 w-full space-y-1 border-t border-white/10 pt-2.5 text-left text-[11px]">
              {(
                [
                  { slot: 'mane', label: 'Mane', val: save.avatar.mane ?? 'none' },
                  { slot: 'tail', label: 'Tail', val: save.avatar.tail ?? 'none' },
                  { slot: 'outfit', label: 'Outfit', val: save.avatar.outfit },
                  { slot: 'accessory', label: 'Head', val: save.avatar.accessory },
                  { slot: 'cape', label: 'Cape', val: save.avatar.cape ?? 'none' },
                  { slot: 'neckwear', label: 'Neck', val: save.avatar.neckwear ?? 'none' },
                  { slot: 'ornament', label: 'Ornament', val: save.avatar.ornament ?? 'none' },
                ] as Array<{ slot: CosmeticSlot; label: string; val: string }>
              ).map((row) => (
                <div key={row.slot} className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">{row.label}:</span>
                  {row.val === 'none' ? (
                    <span className="text-slate-500">None</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => equipSlotValue(row.slot, 'none')}
                      className="flex items-center gap-1 truncate text-amber-200 hover:text-rose-300"
                      title={`Remove ${row.label}`}
                    >
                      <span className="truncate">{COSMETIC_CATALOG.find((c) => c.id === row.val)?.label ?? row.val}</span>
                      <X className="h-3 w-3 shrink-0" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {wardrobeTab === 'skin' ? (
            <div className="grid max-h-[540px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
              {visibleSkins.map((skinItem) => {
                const unlocked = isUnlocked(skinItem.id);
                const equipped = (save.avatar.skin ?? 'classic') === skinItem.id;
                const previewing = previewLockedItemId?.slot === 'skin' && previewLockedItemId.id === skinItem.id;
                const bitsCost = skinItem.unlockRule.bitsCost;
                const canAfford = typeof bitsCost === 'number' && save.bits >= bitsCost;
                const rarityTextClass =
                  skinItem.rarity === 'Legendary'
                    ? 'text-amber-300'
                    : skinItem.rarity === 'Rare'
                      ? 'text-sky-300'
                      : 'text-slate-400';

                return (
                  <div
                    key={skinItem.id}
                    className={`flex min-h-[104px] flex-col justify-between rounded-xl border p-3 text-left transition ${
                      equipped
                        ? 'border-amber-400 bg-amber-500/15 shadow'
                        : previewing
                          ? 'border-sky-400 bg-sky-500/15'
                          : unlocked
                            ? 'border-white/10 bg-slate-950/70 hover:border-amber-300/45'
                            : 'border-white/10 bg-slate-950/50 opacity-90'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (unlocked) {
                          equipSlotValue('skin', skinItem.id);
                        } else {
                          setPreviewLockedItemId(previewing ? null : { slot: 'skin', id: skinItem.id });
                        }
                      }}
                      className="text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`text-[10px] font-bold uppercase tracking-wider ${rarityTextClass}`}>
                            {skinItem.rarity} Skin
                          </div>
                          <div className="mt-0.5 flex items-center gap-2">
                            <span
                              className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
                              style={{
                                background: `linear-gradient(135deg, ${skinItem.previewColor}, ${skinItem.accentColor})`,
                              }}
                            />
                            <span className="truncate text-xs font-bold text-white">{skinItem.label}</span>
                          </div>
                        </div>
                        {equipped ? (
                          <Check className="h-4 w-4 shrink-0 text-amber-300" />
                        ) : !unlocked ? (
                          <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        ) : null}
                      </div>
                      <div className="mt-1.5 text-[11px] leading-snug text-slate-300">
                        {unlocked ? skinItem.description : skinItem.unlockHint}
                      </div>
                    </button>

                    {!unlocked && typeof bitsCost === 'number' && onPurchaseCosmetic && (
                      <button
                        type="button"
                        disabled={!canAfford || purchasingId === skinItem.id}
                        onClick={() => void handleBuyItem(skinItem.id)}
                        className={`mt-2 flex min-h-[32px] w-full items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold transition ${
                          canAfford
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'cursor-not-allowed border border-white/10 bg-slate-900 text-slate-500'
                        }`}
                      >
                        <Coins className="h-3 w-3" />
                        <span>{purchasingId === skinItem.id ? 'Unlocking...' : `Unlock · ${bitsCost} Bits`}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid max-h-[540px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
              {activeCosmetics.map((item) => {
                const unlocked = isUnlocked(item.id);
                const equippedVal =
                  wardrobeTab === 'outfit'
                    ? save.avatar.outfit
                    : wardrobeTab === 'accessory'
                      ? save.avatar.accessory
                      : wardrobeTab === 'mane'
                        ? save.avatar.mane ?? 'none'
                        : wardrobeTab === 'tail'
                          ? save.avatar.tail ?? 'none'
                          : wardrobeTab === 'cape'
                            ? save.avatar.cape ?? 'none'
                            : wardrobeTab === 'neckwear'
                              ? save.avatar.neckwear ?? 'none'
                              : save.avatar.ornament ?? 'none';
                const equipped = equippedVal === item.id;
                const previewing = previewLockedItemId?.slot === wardrobeTab && previewLockedItemId.id === item.id;
                const bitsCost = item.unlockRule.bitsCost;
                const canAfford = typeof bitsCost === 'number' && save.bits >= bitsCost;
                const colSpec = item.collectionId ? getCollectionSpec(item.collectionId) : undefined;

                return (
                  <div
                    key={`${item.slot}-${item.id}`}
                    className={`flex min-h-[104px] flex-col justify-between rounded-xl border p-2.5 text-left transition ${
                      equipped
                        ? 'border-amber-400 bg-amber-500/15 shadow'
                        : previewing
                          ? 'border-sky-400 bg-sky-500/15'
                          : unlocked
                            ? 'border-white/10 bg-slate-950/70 hover:border-amber-300/45'
                            : 'border-white/10 bg-slate-950/50 opacity-90'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (unlocked) {
                          equipSlotValue(wardrobeTab, item.id);
                        } else {
                          setPreviewLockedItemId(previewing ? null : { slot: wardrobeTab, id: item.id });
                        }
                      }}
                      className="flex items-start gap-2.5 text-left"
                    >
                      <div className="shrink-0 rounded-lg border border-white/10 bg-[#0d0b1e] p-1">
                        <CosmeticThumbnailSvg itemId={item.id} slot={item.slot} size={46} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="truncate text-xs font-bold text-white">{item.label}</span>
                          {equipped ? (
                            <Check className="h-4 w-4 shrink-0 text-amber-300" />
                          ) : !unlocked ? (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[10px] text-amber-200/80">
                          {item.rarity}
                          {colSpec ? ` · ${colSpec.name}` : ''}
                        </div>
                        <div className="mt-1 text-[11px] leading-snug text-slate-300">
                          {unlocked ? item.description : item.unlockHint}
                        </div>
                      </div>
                    </button>

                    {!unlocked && typeof bitsCost === 'number' && onPurchaseCosmetic && (
                      <button
                        type="button"
                        disabled={!canAfford || purchasingId === item.id}
                        onClick={() => void handleBuyItem(item.id)}
                        className={`mt-2 flex min-h-[32px] w-full items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold transition ${
                          canAfford
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'cursor-not-allowed border border-white/10 bg-slate-900 text-slate-500'
                        }`}
                      >
                        <Coins className="h-3 w-3" />
                        <span>{purchasingId === item.id ? 'Unlocking...' : `Unlock · ${bitsCost} Bits`}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Sleeves & Audio Settings */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Card Sleeves ({save.unlockedSleeves.length}/{SLEEVE_CATALOG.length})
              </h3>
              <p className="text-[11px] text-slate-400">
                Active: {getSleeveSpec(save.activeSleeveId).name}
              </p>
            </div>
            {onOpenSleeveWorkshop && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenSleeveWorkshop('playmats')}
                  className="flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/15 px-3 text-xs font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Playmats ({PLAYMAT_CATALOG.filter((p) => !p.archived).length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSleeveWorkshop('sleeves')}
                  className="min-h-[34px] whitespace-nowrap rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  Open Sleeve Workshop
                </button>
              </div>
            )}
          </div>
          {/* Dedicated Equipped Battle Playmat Quick Preview */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-fuchsia-400/25 bg-slate-950/75 p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className="relative h-10 w-16 shrink-0 overflow-hidden rounded-lg border border-white/15"
                style={{ background: activePlaymatSpec.fallbackGradient }}
              >
                {activePlaymatSpec.thumbnailUrl && (
                  <img
                    src={activePlaymatSpec.thumbnailUrl}
                    alt={activePlaymatSpec.name}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
                  Equipped Battle Playmat
                </div>
                <div className="truncate text-xs font-bold text-white">{activePlaymatSpec.name}</div>
              </div>
            </div>
            {onOpenSleeveWorkshop && (
              <button
                type="button"
                onClick={() => onOpenSleeveWorkshop('playmats')}
                className="min-h-[32px] shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200 hover:border-fuchsia-300/45 hover:text-white"
              >
                Change
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {save.unlockedSleeves.map((sl) => {
              const spec = getSleeveSpec(sl);
              return (
                <button
                  key={sl}
                  type="button"
                  onClick={() => onSelectSleeve(sl)}
                  className={`flex min-h-[54px] items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left text-xs font-medium transition ${
                    save.activeSleeveId === sl
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-white/10 bg-slate-950/70 text-slate-200 hover:border-amber-300/40'
                  }`}
                >
                  <CardSleeveArt sleeveId={spec.id} className="h-10 w-7 shrink-0 border-white/25" compact />
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{spec.name}</div>
                    <div className="text-[10px] text-slate-400">{spec.rarity}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Volume2 className="h-4 w-4 text-sky-400" />
            <span>Audio & Accessibility</span>
          </div>
          <div>
            <div className="flex justify-between text-xs text-slate-300">
              <span>Master Volume</span>
              <span className="font-mono-num">{Math.round(save.settings.masterVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={save.settings.masterVolume}
              onChange={(e) => onUpdateSettings({ ...save.settings, masterVolume: Number(e.target.value) })}
              className="mt-1 w-full accent-amber-400"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-slate-950/70 px-3">
              <input
                type="checkbox"
                checked={save.settings.sfxEnabled}
                onChange={(e) => onUpdateSettings({ ...save.settings, sfxEnabled: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
              <span>Sound Effects</span>
            </label>
            <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-slate-950/70 px-3">
              <input
                type="checkbox"
                checked={save.settings.musicEnabled}
                onChange={(e) => onUpdateSettings({ ...save.settings, musicEnabled: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
              <span>Ambient Music</span>
            </label>
            <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-slate-950/70 px-3">
              <input
                type="checkbox"
                checked={save.settings.reducedMotion}
                onChange={(e) => onUpdateSettings({ ...save.settings, reducedMotion: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
              <span>Reduced Motion</span>
            </label>
            <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-slate-950/70 px-3">
              <input
                type="checkbox"
                checked={save.settings.showPlaceholdersLabel}
                onChange={(e) => onUpdateSettings({ ...save.settings, showPlaceholdersLabel: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
              <span>Art Placeholder Labels</span>
            </label>
          </div>
        </div>
      </div>

      {/* Save Backup / Restore / Reset */}
      <div className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
        <h3 className="text-sm font-semibold text-white">Local Save Backup & Recovery</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportSaveFile}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
          >
            <Download className="h-4 w-4" />
            <span>Download JSON Save Backup</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset Profile</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetSave();
                }}
                className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-xs font-bold text-white"
              >
                Confirm Full Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[44px] rounded-xl border border-white/15 px-3 text-xs text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <div className="pt-2">
          <textarea
            rows={3}
            value={backupText}
            onChange={(e) => setBackupText(e.target.value)}
            placeholder="Paste exported JSON save string here to restore progress..."
            className="w-full rounded-xl border border-white/15 bg-slate-950 p-3 font-mono-num text-[11px] text-white"
          />
          <button
            type="button"
            disabled={!backupText.trim()}
            onClick={() => {
              const err = onImportSaveJson(backupText);
              setStatusMsg(err ?? 'Save profile restored successfully!');
              if (!err) setBackupText('');
            }}
            className="mt-2 flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-200 disabled:opacity-40"
          >
            <Upload className="h-4 w-4" />
            <span>Restore From JSON</span>
          </button>
        </div>

        {statusMsg && <div className="text-xs font-medium text-emerald-300">{statusMsg}</div>}
      </div>

      {/* Match History */}
      <div className="rounded-2xl border border-white/10 bg-[#171436] p-4">
        <h3 className="text-sm font-semibold text-white">Recent Match History ({save.matchHistory.length})</h3>
        {save.matchHistory.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">No completed matches yet.</p>
        ) : (
          <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto">
            {save.matchHistory.map((m) => {
              const pMcCard = m.playerMainCharacterId ? cardDB.getCardById(m.playerMainCharacterId) : undefined;
              const oppNpc = EQUESTRIA_NPCS.find((n) => n.name === m.opponentName);
              const oppCardId = m.opponentMainCharacterId ?? oppNpc?.portraitCardId;
              const oppCard = oppCardId ? cardDB.getCardById(oppCardId) : undefined;
              return (
                <div key={m.matchId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/75 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2.5">
                    {(pMcCard || oppCard) && (
                      <div className="flex items-center gap-1">
                        {pMcCard && <CardThumbnail card={pMcCard} customImages={customImages} size="xs" />}
                        {oppCard && <CardThumbnail card={oppCard} customImages={customImages} size="xs" />}
                      </div>
                    )}
                    <div>
                      <span className={m.won ? 'font-bold text-emerald-300' : 'font-bold text-rose-300'}>
                        {m.won ? 'WIN' : 'LOSS'}
                      </span>{' '}
                      vs <span className="font-semibold text-white">{m.opponentName}</span>{' '}
                      <span className="text-slate-400">({m.mode.replace('_', ' ')})</span>
                    </div>
                  </div>
                  <div className="font-mono-num text-[11px] text-slate-400">
                    {m.turns} Turns · Stage {m.playerStoryStage}–{m.opponentStoryStage}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Developer Tools Panel (Strictly hidden unless explicitly activated) */}
      {developerMode && (
        <div className="rounded-2xl border border-amber-400/35 bg-[#191538] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Developer Tools (Internal Only)
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300">
                Hidden from ordinary players. Access anytime via <code className="text-amber-200">?dev=centre</code>, <code className="text-amber-200">?dev=artwork</code>, <code className="text-amber-200">?dev=effects</code>, <code className="text-amber-200">?dev=stability</code>, <code className="text-amber-200">Ctrl+Shift+D</code>, or 5 taps on the footer build label.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {onOpenDeveloperCentre && (
                <button
                  type="button"
                  onClick={onOpenDeveloperCentre}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl bg-sky-400 px-4 text-xs font-bold text-slate-950 shadow-sm hover:bg-sky-300"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Open Developer Control Centre</span>
                </button>
              )}
              {onOpenDeveloperStability && (
                <button
                  type="button"
                  onClick={onOpenDeveloperStability}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <Activity className="h-4 w-4" />
                  <span>Open Stability Dashboard</span>
                </button>
              )}
              {onOpenDeveloperEffectLab && (
                <button
                  type="button"
                  onClick={onOpenDeveloperEffectLab}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl bg-purple-500 px-4 text-xs font-bold text-white hover:bg-purple-400"
                >
                  <FlaskConical className="h-4 w-4" />
                  <span>Open Card Effect Testing Lab</span>
                </button>
              )}
              {onOpenDeveloperImporter && (
                <button
                  type="button"
                  onClick={onOpenDeveloperImporter}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>Open Bulk Card Artwork Importer</span>
                </button>
              )}
              {onLockDeveloperMode && (
                <button
                  type="button"
                  onClick={onLockDeveloperMode}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Hide Dev Tools</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Subtle footer build label (also acts as silent 5-tap developer unlock for mobile browsers) */}
      <div className="pb-2 text-center">
        <span
          onClick={handleVersionTapUnlock}
          className="select-none font-mono-num text-[10px] text-slate-500"
        >
          Legends of Equestria · {PLAYTEST_VERSION} · {cardDB.getAllCards().length} Cards
        </span>
      </div>
    </div>
  );
};
