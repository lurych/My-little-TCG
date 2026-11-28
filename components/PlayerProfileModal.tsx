import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Coins,
  Copy,
  Crown,
  Eye,
  Flag,
  Heart,
  Layers,
  Lock,
  Palette,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldBan,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ACHIEVEMENTS } from '../data/campaign/storyCampaign';
import { cardDB } from '../data/cards/cardDatabase';
import { getNpcById } from '../data/characters/npcs';
import { getCosmeticSpec, getSkinSpec } from '../data/cosmetics/cosmeticCatalog';
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  DEFAULT_SOCIAL_PRIVACY,
  isProfileCosmeticUnlocked,
  isProfileCosmeticVisibleToPlayer,
  PROFILE_BANNERS,
  PROFILE_EFFECTS,
  PROFILE_FRAMES,
  PROFILE_PATTERNS,
  PROFILE_TITLES,
} from '../data/cosmetics/profileCosmetics';
import { getSleeveSpec } from '../data/cosmetics/sleeveCatalog';
import { getCmsBannerVisual, subscribeCmsRuntime } from '../game/cmsRuntimeRegistry';
import { xpForNextLevel } from '../game/progressionManager';
import type { CardImageOverride, KayouCard } from '../types/card';
import type { BlockedChatUser } from '../types/chat';
import type { PlayerSaveState, ProfileCustomization, SocialPrivacySettings } from '../types/rpg';
import type { PublicPlayerProfile } from '../types/social';
import { NpcPortrait } from './NpcPortrait';
import { CardThumbnail } from './CardThumbnail';
import { PlayerBannerCard } from './PlayerBannerCard';
import { PonyAvatarSvg } from './PonyAvatarSvg';

export type ProfileModalTab = 'overview' | 'customize' | 'privacy';

interface PlayerProfileModalProps {
  profile: PublicPlayerProfile;
  save?: PlayerSaveState;
  customImages?: Record<string, CardImageOverride>;
  initialTab?: ProfileModalTab;
  privacy?: SocialPrivacySettings;
  blockedUsers?: BlockedChatUser[];
  isSignedIn?: boolean;
  isManualAway?: boolean;
  onSetManualAway?: (away: boolean) => void;
  onClose: () => void;
  onSendFriendRequest: (userId: string) => Promise<void> | void;
  onRespondFriendRequest: (requestId: string, action: 'accept' | 'decline' | 'cancel') => Promise<void> | void;
  onRemoveFriend: (userId: string) => Promise<void> | void;
  onInviteToMatch: (userId: string) => Promise<void> | void;
  onBlockUser: (userId: string, displayName: string) => Promise<void> | void;
  onUnblockUser: (userId: string) => Promise<void> | void;
  onReportPlayer?: (
    targetUserId: string,
    reason: string,
    details?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveCustomization?: (params: {
    displayName: string;
    customization: ProfileCustomization;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSavePrivacy?: (privacy: SocialPrivacySettings) => Promise<{ ok: boolean; error?: string }>;
  onPurchaseCosmetic?: (cosmeticId: string) => Promise<boolean> | boolean | void;
  onOpenWardrobe?: () => void;
  onInspectCard?: (card: KayouCard) => void;
  onViewProfile?: (userId: string) => void;
  onOpenAuth?: (mode: 'login' | 'register') => void;
}

const REPORT_REASONS = [
  'Inappropriate display name or bio',
  'Harassment or unsporting behavior',
  'Spam or unwanted invites',
  'Suspicious match behavior',
];

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  profile,
  save,
  customImages,
  initialTab = 'overview',
  privacy: propPrivacy,
  blockedUsers = [],
  isSignedIn = false,
  isManualAway = false,
  onSetManualAway,
  onClose,
  onSendFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  onInviteToMatch,
  onBlockUser,
  onUnblockUser,
  onReportPlayer,
  onSaveCustomization,
  onSavePrivacy,
  onPurchaseCosmetic,
  onOpenWardrobe,
  onInspectCard,
  onViewProfile,
  onOpenAuth,
}) => {
  const isSelf = profile.friendshipStatus === 'self';
  const [activeTab, setActiveTab] = useState<ProfileModalTab>(isSelf ? initialTab : 'overview');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Report state (other players)
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reportFeedback, setReportFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Customization draft state (self)
  const initialCustom = useMemo<ProfileCustomization>(
    () => ({
      ...DEFAULT_PROFILE_CUSTOMIZATION,
      ...(save?.profileCustomization ?? profile.customization ?? {}),
    }),
    [save?.profileCustomization, profile.customization]
  );
  const [draftName, setDraftName] = useState(profile.displayName);
  const [draftCustom, setDraftCustom] = useState<ProfileCustomization>(initialCustom);
  const [profileCosmeticFilter, setProfileCosmeticFilter] = useState<
    'all' | 'banners' | 'frames' | 'patterns' | 'effects' | 'titles'
  >('all');
  const [profileCosmeticSearch, setProfileCosmeticSearch] = useState('');
  const [cmsTick, setCmsTick] = useState(0);
  useEffect(() => subscribeCmsRuntime(() => setCmsTick((t) => t + 1)), []);
  const [cardSearch, setCardSearch] = useState('');
  const [purchasingId, setPurchasingId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Privacy draft state (self)
  const [draftPrivacy, setDraftPrivacy] = useState<SocialPrivacySettings>(
    propPrivacy ?? save?.privacy ?? DEFAULT_SOCIAL_PRIVACY
  );
  const [privacyFeedback, setPrivacyFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setDraftName(profile.displayName);
    setDraftCustom(initialCustom);
  }, [profile.userId, profile.displayName, initialCustom]);

  useEffect(() => {
    setDraftPrivacy(propPrivacy ?? save?.privacy ?? DEFAULT_SOCIAL_PRIVACY);
  }, [propPrivacy, save?.privacy]);

  useEffect(() => {
    if (!isSelf && activeTab !== 'overview') {
      setActiveTab('overview');
    }
  }, [isSelf, activeTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const runAction = async (fn: () => Promise<void> | void) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const canInvite =
    profile.friendshipStatus === 'friends' &&
    profile.presence.status !== 'offline' &&
    profile.presence.status !== 'in_match';

  // Live banner state: shows draft while customizing on own profile
  const previewCustomization = isSelf && activeTab === 'customize' ? draftCustom : profile.customization ?? initialCustom;
  const previewName = isSelf && activeTab === 'customize' ? (draftName.trim() || profile.displayName) : profile.displayName;

  const xpNeeded = isSelf && save ? xpForNextLevel(save.level) : profile.xpNext;
  const xpValue = isSelf && save ? save.xp : profile.xp;

  const companionNpc = useMemo(() => {
    const cid = isSelf && save ? save.activeCompanionId : profile.stats.activeCompanionId;
    return cid ? getNpcById(cid) : undefined;
  }, [isSelf, save, profile.stats.activeCompanionId]);

  const showcaseCards = useMemo(() => {
    if (isSelf && save) {
      return (save.profileCustomization?.featuredCardIds ?? [])
        .filter((id) => (save.collection[id] ?? 0) > 0)
        .map((id) => cardDB.getCardById(id))
        .filter((c): c is KayouCard => Boolean(c));
    }
    return (profile.featuredCards ?? [])
      .map((item) => cardDB.getCardById(item.id))
      .filter((c): c is KayouCard => Boolean(c));
  }, [isSelf, save, profile.featuredCards]);

  const ownedCardChoices = useMemo(() => {
    if (!save) return [];
    const q = cardSearch.trim().toLowerCase();
    return Object.entries(save.collection)
      .filter(([, count]) => count > 0)
      .map(([id, count]) => ({ card: cardDB.getCardById(id), count }))
      .filter((entry): entry is { card: KayouCard; count: number } => Boolean(entry.card))
      .filter(({ card }) =>
        !q
          ? true
          : card.name.toLowerCase().includes(q) ||
            card.cardNumber.toLowerCase().includes(q) ||
            card.rarity.toLowerCase().includes(q)
      )
      .sort((a, b) => a.card.name.localeCompare(b.card.name))
      .slice(0, 24);
  }, [save, cardSearch]);

  const earnedAchievementsSelf = useMemo(() => {
    if (!save) return [];
    const unlocked = new Set(save.unlockedAchievements ?? []);
    return ACHIEVEMENTS.filter((a) => unlocked.has(a.id)).map((a) => ({
      ...a,
      unlockedAt: save.achievementUnlockedAt?.[a.id],
    }));
  }, [save]);

  const toggleFeaturedAchievement = (achId: string) => {
    setDraftCustom((prev) => {
      const exists = prev.featuredAchievementIds.includes(achId);
      if (exists) {
        return { ...prev, featuredAchievementIds: prev.featuredAchievementIds.filter((id) => id !== achId) };
      }
      if (prev.featuredAchievementIds.length >= 4) {
        return { ...prev, featuredAchievementIds: [...prev.featuredAchievementIds.slice(1), achId] };
      }
      return { ...prev, featuredAchievementIds: [...prev.featuredAchievementIds, achId] };
    });
  };

  const toggleFeaturedCard = (cardId: string) => {
    setDraftCustom((prev) => {
      const exists = prev.featuredCardIds.includes(cardId);
      if (exists) {
        return { ...prev, featuredCardIds: prev.featuredCardIds.filter((id) => id !== cardId) };
      }
      if (prev.featuredCardIds.length >= 4) {
        return { ...prev, featuredCardIds: [...prev.featuredCardIds.slice(1), cardId] };
      }
      return { ...prev, featuredCardIds: [...prev.featuredCardIds, cardId] };
    });
  };

  const handleSaveCustomizationClick = async () => {
    const cleanName = draftName.trim();
    if (cleanName.length < 2 || cleanName.length > 24) {
      setSaveFeedback({ ok: false, text: 'Display name must be 2–24 characters.' });
      return;
    }
    if (!onSaveCustomization) return;
    setBusy(true);
    setSaveFeedback(null);
    const res = await onSaveCustomization({ displayName: cleanName, customization: draftCustom });
    setBusy(false);
    setSaveFeedback(
      res.ok
        ? { ok: true, text: 'Profile banner, frame, title & showcases saved!' }
        : { ok: false, text: res.error ?? 'Could not save customization.' }
    );
  };

  const handleSavePrivacyClick = async () => {
    if (!onSavePrivacy) return;
    setBusy(true);
    setPrivacyFeedback(null);
    const res = await onSavePrivacy(draftPrivacy);
    setBusy(false);
    setPrivacyFeedback(
      res.ok
        ? { ok: true, text: 'Privacy & safety preferences saved!' }
        : { ok: false, text: res.error ?? 'Could not save privacy settings.' }
    );
  };

  const handleBuyCosmeticAndSelect = async (
    id: string,
    onSelect: () => void
  ) => {
    if (!onPurchaseCosmetic || purchasingId) return;
    setPurchasingId(id);
    try {
      const ok = await onPurchaseCosmetic(id);
      if (ok !== false) {
        onSelect();
      }
    } finally {
      setPurchasingId(null);
    }
  };

  const cosmeticsBreakdown = useMemo(() => {
    const av = isSelf && save ? save.avatar : profile.avatar;
    if (!av) return [];
    const rows: Array<{ slot: string; label: string }> = [
      { slot: 'Skin', label: getSkinSpec(av.skin ?? 'classic')?.label ?? 'Classic Coat' },
      { slot: 'Mane', label: av.mane && av.mane !== 'none' ? getCosmeticSpec('mane', av.mane)?.label ?? 'None' : 'None' },
      { slot: 'Tail', label: av.tail && av.tail !== 'none' ? getCosmeticSpec('tail', av.tail)?.label ?? 'None' : 'None' },
      { slot: 'Outfit', label: getCosmeticSpec('outfit', av.outfit)?.label ?? 'None' },
      { slot: 'Accessory', label: getCosmeticSpec('accessory', av.accessory)?.label ?? 'None' },
      { slot: 'Cape', label: getCosmeticSpec('cape', av.cape ?? 'none')?.label ?? 'None' },
      { slot: 'Neckwear', label: getCosmeticSpec('neckwear', av.neckwear ?? 'none')?.label ?? 'None' },
      { slot: 'Ornament', label: getCosmeticSpec('ornament', av.ornament ?? 'none')?.label ?? 'None' },
    ];
    if (isSelf && save) {
      rows.push({ slot: 'Sleeves', label: getSleeveSpec(save.activeSleeveId).name });
    } else if (profile.equippedCosmetics?.sleeveName) {
      rows.push({ slot: 'Sleeves', label: profile.equippedCosmetics.sleeveName });
    }
    return rows.filter((r) => r.label && r.label !== 'None' && r.label !== 'Classic Coat');
  }, [isSelf, save, profile.avatar, profile.equippedCosmetics]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${profile.displayName} player profile`}
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-300/20 bg-[#12102b] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header with Close button */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#151233] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <Crown className="h-4 w-4" />
            <span>{isSelf ? 'Your Player Identity & Profile' : 'Player Profile'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 sm:p-5">
          {/* Interactive Banner Preview */}
          <PlayerBannerCard
            displayName={previewName}
            publicTag={profile.publicTag}
            avatar={isSelf && save ? save.avatar : profile.avatar}
            level={isSelf && save ? save.level : profile.level}
            ponyTypeLabel={isSelf && save ? save.avatar.ponyType : profile.avatar?.ponyType}
            bits={isSelf && save ? save.bits : undefined}
            xp={xpValue}
            xpNeeded={xpNeeded}
            presence={profile.presence}
            customization={previewCustomization}
            mutualFriendsCount={profile.mutualFriendsCount ?? 0}
            isSelf={isSelf}
            reducedMotion={save?.settings?.reducedMotion}
          />

          {/* Self Navigation Tabs */}
          {isSelf && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-[#171436] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                  activeTab === 'overview'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Overview</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('customize')}
                className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                  activeTab === 'customize'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                <span>Customize Banner</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('privacy')}
                className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                  activeTab === 'privacy'
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Privacy &amp; Safety</span>
              </button>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 1: PROFILE OVERVIEW                                         */}
          {/* =============================================================== */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* Guest prompt notice for self */}
              {isSelf && !isSignedIn && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-950/25 px-3.5 py-2.5 text-xs">
                  <span className="text-amber-100">
                    Customize your banner locally now — sign in or create an account to share your profile with friends!
                  </span>
                  {onOpenAuth && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAuth('register');
                      }}
                      className="min-h-[36px] shrink-0 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      Create Account
                    </button>
                  )}
                </div>
              )}

              {/* Public ID & Wardrobe Quick Link */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#171436] px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="text-slate-400">Player ID: </span>
                  <span className="font-mono-num text-slate-100 select-all">{profile.userId}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(profile.userId);
                      setCopiedId(true);
                      window.setTimeout(() => setCopiedId(false), 1800);
                    }}
                    className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-medium text-slate-200 hover:bg-white/10"
                  >
                    {copiedId ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
                  </button>
                  {isSelf && onOpenWardrobe && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenWardrobe();
                      }}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-500/15 px-3 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      <Crown className="h-3.5 w-3.5" />
                      <span>Pony Wardrobe</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Other-player social / friendship controls */}
              {!isSelf && (
                <div className="rounded-xl border border-white/10 bg-[#171436] p-3.5 space-y-2.5">
                  {profile.friendshipStatus === 'friends' && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy || !canInvite}
                        onClick={() => void runAction(() => onInviteToMatch(profile.userId))}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Swords className="h-4 w-4" />
                        <span>
                          {canInvite
                            ? 'Invite to Match'
                            : profile.presence.status === 'in_match'
                              ? 'Currently in Match'
                              : 'Friend Offline'}
                        </span>
                      </button>

                      {!confirmRemove ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmRemove(true)}
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                        >
                          <UserMinus className="h-4 w-4" />
                          <span>Remove Friend</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(async () => {
                              await onRemoveFriend(profile.userId);
                              setConfirmRemove(false);
                            })
                          }
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-500"
                        >
                          <span>Confirm Remove</span>
                        </button>
                      )}
                    </div>
                  )}

                  {profile.friendshipStatus === 'none' && (
                    profile.canReceiveFriendRequests === false ? (
                      <div className="rounded-xl border border-white/10 bg-slate-950/65 px-3 py-2.5 text-center text-xs text-slate-400">
                        This player has disabled incoming friend requests in their privacy settings.
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction(() => onSendFriendRequest(profile.userId))}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                      >
                        <UserPlus className="h-4 w-4" />
                        <span>Send Friend Request</span>
                      </button>
                    )
                  )}

                  {profile.friendshipStatus === 'outgoing_pending' && profile.pendingRequestId && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-400/30 bg-sky-950/35 px-3 py-2 text-xs">
                      <span className="text-sky-200">Friend request pending...</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(() => onRespondFriendRequest(profile.pendingRequestId!, 'cancel'))
                        }
                        className="min-h-[36px] rounded-lg border border-white/15 bg-white/5 px-3 font-semibold text-slate-200 hover:bg-white/10"
                      >
                        Cancel Request
                      </button>
                    </div>
                  )}

                  {profile.friendshipStatus === 'incoming_pending' && profile.pendingRequestId && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(() => onRespondFriendRequest(profile.pendingRequestId!, 'accept'))
                        }
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        <UserCheck className="h-4 w-4" />
                        <span>Accept Request</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(() => onRespondFriendRequest(profile.pendingRequestId!, 'decline'))
                        }
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-slate-200 hover:bg-white/10"
                      >
                        <span>Decline</span>
                      </button>
                    </div>
                  )}

                  {profile.friendshipStatus === 'blocked_me' && (
                    <div className="rounded-xl border border-rose-400/30 bg-rose-950/30 p-3 text-center text-xs text-rose-200">
                      You cannot message or invite this player.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {profile.friendshipStatus === 'blocked_by_me' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction(() => onUnblockUser(profile.userId))}
                          className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          <span>Unblock Player</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction(() => onBlockUser(profile.userId, profile.displayName))}
                          className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                        >
                          <ShieldBan className="h-4 w-4" />
                          <span>Block</span>
                        </button>
                      )}
                      {onReportPlayer && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowReportForm((v) => !v);
                            setReportFeedback(null);
                          }}
                          className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-300 hover:bg-white/10"
                        >
                          <Flag className="h-3.5 w-3.5 text-amber-300" />
                          <span>Report</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Trophy className="h-3.5 w-3.5 text-amber-300" />
                      <span>Joined {new Date(profile.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>

                  {showReportForm && onReportPlayer && (
                    <div className="rounded-xl border border-amber-400/30 bg-slate-950/75 p-3 space-y-2.5 text-xs">
                      <div className="font-semibold text-amber-200">Report Player Profile</div>
                      <select
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-900 px-2.5 text-xs text-white"
                      >
                        {REPORT_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        maxLength={200}
                        value={reportDetails}
                        onChange={(e) => setReportDetails(e.target.value)}
                        placeholder="Optional context..."
                        className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-900 px-2.5 text-xs text-white placeholder:text-slate-500"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            const res = await onReportPlayer(profile.userId, reportReason, reportDetails);
                            setBusy(false);
                            setReportFeedback(
                              res.ok
                                ? { ok: true, text: 'Report submitted safely. Thank you!' }
                                : { ok: false, text: res.error ?? 'Could not submit report.' }
                            );
                            if (res.ok) {
                              setReportDetails('');
                            }
                          }}
                          className="min-h-[36px] rounded-lg bg-rose-500 px-3 text-xs font-bold text-white hover:bg-rose-400"
                        >
                          Submit Report
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowReportForm(false)}
                          className="min-h-[36px] rounded-lg border border-white/15 px-3 text-xs text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                      {reportFeedback && (
                        <div className={reportFeedback.ok ? 'text-emerald-300' : 'text-rose-300'}>
                          {reportFeedback.text}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Restricted View Notice */}
              {profile.privacyRestricted ? (
                <div className="rounded-2xl border border-white/10 bg-[#171436] p-6 text-center space-y-2">
                  <Shield className="mx-auto h-7 w-7 text-slate-400" />
                  <div className="font-display text-base font-bold text-white">Profile Showcase Restricted</div>
                  <p className="text-xs text-slate-400">
                    {profile.displayName} limits detailed stats, cards, and achievement showcases based on their privacy preferences.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mutual Friends Strip */}
                  {!isSelf && (profile.mutualFriendsPreview?.length ?? 0) > 0 && (
                    <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                        <Users className="h-4 w-4" />
                        <span>Mutual Friends ({profile.mutualFriendsCount})</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {profile.mutualFriendsPreview!.map((mf) => (
                          <button
                            key={mf.userId}
                            type="button"
                            onClick={() => onViewProfile?.(mf.userId)}
                            className="flex min-h-[36px] items-center gap-2 rounded-xl border border-white/10 bg-slate-950/75 px-2.5 py-1 text-xs hover:border-sky-400/45"
                          >
                            {mf.avatar ? (
                              <PonyAvatarSvg avatar={mf.avatar} size={24} />
                            ) : (
                              <span className="font-bold text-amber-300">{mf.displayName[0]}</span>
                            )}
                            <span className="font-semibold text-white">{mf.displayName}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Match & Collection Stats */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-center">
                    <div className="rounded-xl border border-white/10 bg-[#171436] p-3">
                      <div className="font-mono-num text-lg font-bold text-amber-300">{profile.stats.elo}</div>
                      <div className="text-[11px] text-slate-400">
                        {profile.competitive?.rankTierName ? `${profile.competitive.rankTierName} ELO` : 'ELO Rating'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#171436] p-3">
                      <div className="font-mono-num text-lg font-bold text-emerald-300">
                        {isSelf && save ? `${save.stats.matchesWon}/${save.stats.matchesPlayed}` : `${profile.stats.matchesWon}/${profile.stats.matchesPlayed}`}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Wins / Played ({profile.stats.winRate}%)
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#171436] p-3">
                      <div className="font-mono-num text-lg font-bold text-sky-300">
                        {isSelf && save ? Object.keys(save.collection).length : profile.stats.uniqueCardsCollected ?? 0}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Cards ({profile.stats.collectionCompletionPct ?? 0}%)
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#171436] p-3">
                      <div className="font-mono-num text-lg font-bold text-purple-300">
                        {isSelf && save ? save.unlockedAchievements.length : profile.stats.unlockedAchievementsCount ?? 0}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Achievements · {isSelf && save ? save.completedQuests.length : profile.stats.completedQuestsCount ?? 0} Quests
                      </div>
                    </div>
                  </div>

                  {/* Online Competitive & Ranked Statistics */}
                  {profile.competitive && (
                    <section className="rounded-2xl border border-amber-400/25 bg-[#171436] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                          <Trophy className="h-4 w-4" />
                          <span>Online Competitive Record</span>
                        </div>
                        <span className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 font-mono-num text-[11px] font-bold text-amber-200">
                          {profile.competitive.rankTierName} · Peak {profile.competitive.peakElo} ({profile.competitive.peakRankTierName})
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                        <div className="rounded-xl border border-white/10 bg-slate-950/70 p-2.5">
                          <div className="text-[10px] text-slate-400">Multiplayer W-L-D</div>
                          <div className="mt-0.5 font-mono-num font-bold text-white">
                            {profile.competitive.mpWins}-{profile.competitive.mpLosses}-{profile.competitive.mpDraws}{' '}
                            <span className="text-emerald-300">({profile.competitive.mpWinRate}%)</span>
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-slate-950/70 p-2.5">
                          <div className="text-[10px] text-slate-400">Win Streak (Now / Best)</div>
                          <div className="mt-0.5 font-mono-num font-bold text-sky-300">
                            {profile.competitive.currentWinStreak} / {profile.competitive.bestWinStreak}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-slate-950/70 p-2.5">
                          <div className="text-[10px] text-slate-400">Online Matches</div>
                          <div className="mt-0.5 font-mono-num font-bold text-amber-200">
                            {profile.competitive.mpWins}W · {profile.competitive.mpMatches} Played
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-slate-950/70 p-2.5">
                          <div className="text-[10px] text-slate-400">Tournaments</div>
                          <div className="mt-0.5 font-mono-num font-bold text-purple-200">
                            {profile.competitive.tournamentsWon} Won · {profile.competitive.tournamentsEntered} Entered
                          </div>
                        </div>
                      </div>

                      {(profile.competitive.favouriteDeckName || profile.competitive.favouriteCardId) && (
                        <div className="flex flex-wrap gap-2 text-[11px]">
                          {profile.competitive.favouriteDeckName && (
                            <div className="rounded-lg border border-white/10 bg-slate-950/65 px-2.5 py-1 text-slate-300">
                              Favourite Deck:{' '}
                              <span className="font-semibold text-white">{profile.competitive.favouriteDeckName}</span>
                            </div>
                          )}
                          {profile.competitive.favouriteCardId && (
                            <div className="rounded-lg border border-white/10 bg-slate-950/65 px-2.5 py-1 text-slate-300">
                              Signature Card:{' '}
                              <span className="font-semibold text-amber-200">
                                {profile.competitive.favouriteCardName ??
                                  cardDB.getCardById(profile.competitive.favouriteCardId)?.name ??
                                  profile.competitive.favouriteCardId}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {(profile.competitive.recentMatches?.length ?? 0) > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-400">Recent Verified Online Matches</div>
                          <div className="space-y-1">
                            {(profile.competitive.recentMatches ?? []).slice(0, 5).map((rm) => {
                              const outcomeLabel = rm.won === true ? 'win' : rm.won === false ? 'loss' : 'draw';
                              return (
                              <div
                                key={rm.matchId}
                                className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/65 px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className={`rounded px-1.5 py-0.5 font-bold uppercase text-[10px] ${
                                      outcomeLabel === 'win'
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : outcomeLabel === 'loss'
                                          ? 'bg-rose-500/20 text-rose-300'
                                          : 'bg-slate-500/20 text-slate-300'
                                    }`}
                                  >
                                    {outcomeLabel}
                                  </span>
                                  <span className="truncate font-semibold text-white">vs {rm.opponentName}</span>
                                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] capitalize text-slate-400">
                                    {rm.mode}
                                  </span>
                                </div>
                                <div className="flex shrink-0 items-center gap-2 font-mono-num text-[10px]">
                                  {rm.eloDelta !== undefined && rm.eloDelta !== 0 && (
                                    <span className={rm.eloDelta > 0 ? 'text-emerald-300' : 'text-rose-300'}>
                                      {rm.eloDelta > 0 ? `+${rm.eloDelta}` : rm.eloDelta} ELO
                                    </span>
                                  )}
                                  <span className="text-slate-400">
                                    {new Date(rm.endedAt).toLocaleDateString()}
                                  </span>
                                </div>
                              </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                  {/* Active Companion & Featured Deck */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-300">
                        <Heart className="h-4 w-4" />
                        <span>Active Companion</span>
                      </div>
                      {companionNpc ? (
                        <div className="flex items-center gap-3">
                          <NpcPortrait npc={companionNpc} size="md" />
                          <div className="min-w-0">
                            <div className="truncate font-display text-sm font-bold text-white">{companionNpc.name}</div>
                            <div className="truncate text-[11px] text-amber-300">{companionNpc.title}</div>
                            <div className="mt-1 text-[11px] text-slate-300">{companionNpc.companionBonus}</div>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">No companion currently accompanying this duelist.</p>
                      )}
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-300">
                        <Layers className="h-4 w-4" />
                        <span>Featured Deck</span>
                      </div>
                      {profile.featuredDeck ? (
                        <div>
                          <div className="font-display text-sm font-bold text-white">{profile.featuredDeck.name}</div>
                          <div className="mt-1 font-mono-num text-[11px] text-slate-300">
                            {profile.featuredDeck.mainDeckCount} Main Cards ·{' '}
                            {cardDB.getCardById(profile.featuredDeck.mainCharacterId)?.name ?? 'Featured Build'}
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">No featured deck pinned yet.</p>
                      )}
                    </div>
                  </div>

                  {/* Achievements Showcase */}
                  <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                        <Award className="h-4 w-4" />
                        <span>Achievements Showcase</span>
                      </div>
                      {isSelf && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('customize')}
                          className="text-[11px] font-semibold text-sky-300 hover:underline"
                        >
                          Choose Featured
                        </button>
                      )}
                    </div>
                    {(profile.featuredAchievements?.length ?? 0) === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/50 p-3 text-xs text-slate-400">
                        No achievements earned or pinned yet.
                      </div>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {profile.featuredAchievements!.map((ach) => (
                          <div
                            key={ach.id}
                            className="flex items-start gap-2.5 rounded-xl border border-amber-300/25 bg-slate-950/75 p-3"
                          >
                            <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold text-white">{ach.title}</div>
                              <div className="text-[11px] text-slate-300">{ach.description}</div>
                              {ach.unlockedAt && (
                                <div className="mt-1 font-mono-num text-[10px] text-slate-400">
                                  Earned {new Date(ach.unlockedAt).toLocaleDateString()}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Featured Card Collection Showcase */}
                  <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                        <Sparkles className="h-4 w-4" />
                        <span>Featured Cards ({showcaseCards.length}/4)</span>
                      </div>
                      {isSelf && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('customize')}
                          className="text-[11px] font-semibold text-sky-300 hover:underline"
                        >
                          Edit Cards
                        </button>
                      )}
                    </div>
                    {showcaseCards.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/50 p-3 text-xs text-slate-400">
                        No favorite cards pinned to this profile showcase yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {showcaseCards.map((card) => (
                          <div
                            key={card.id}
                            className="flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/75 p-2.5 text-center"
                          >
                            <CardThumbnail
                              card={card}
                              customImages={customImages}
                              size="md"
                              onClick={onInspectCard ? () => onInspectCard(card) : undefined}
                            />
                            <div className="w-full truncate text-[11px] font-bold text-white">{card.name}</div>
                            <div className="font-mono-num text-[10px] text-amber-300">
                              {card.cardNumber} · {card.rarity}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Equipped Pony Wardrobe Summary */}
                  {cosmeticsBreakdown.length > 0 && (
                    <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-200">
                        <Crown className="h-4 w-4 text-amber-300" />
                        <span>Equipped Pony Wardrobe</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {cosmeticsBreakdown.map((item) => (
                          <div
                            key={item.slot}
                            className="rounded-lg border border-white/10 bg-slate-950/75 px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="text-slate-400">{item.slot}: </span>
                            <span className="font-semibold text-slate-100">{item.label}</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: CUSTOMIZE BANNER & PROFILE (OWN PROFILE ONLY)            */}
          {/* =============================================================== */}
          {isSelf && activeTab === 'customize' && save && (
            <div className="space-y-5">
              {/* Save / Reset / Wardrobe Sticky Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/25 bg-[#171436] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveCustomizationClick()}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    <span>{busy ? 'Saving...' : 'Save & Apply Changes'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setDraftName(profile.displayName);
                      setDraftCustom(initialCustom);
                      setSaveFeedback(null);
                    }}
                    className="min-h-[42px] rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setDraftCustom(DEFAULT_PROFILE_CUSTOMIZATION);
                      setSaveFeedback(null);
                    }}
                    className="flex min-h-[42px] items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-300 hover:bg-white/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Default</span>
                  </button>
                </div>

                {onOpenWardrobe && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenWardrobe();
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                  >
                    <Crown className="h-3.5 w-3.5" />
                    <span>Open Pony Wardrobe</span>
                  </button>
                )}
              </div>

              {saveFeedback && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                    saveFeedback.ok
                      ? 'border-emerald-400/40 bg-emerald-950/35 text-emerald-200'
                      : 'border-rose-400/40 bg-rose-950/35 text-rose-200'
                  }`}
                >
                  {saveFeedback.text}
                </div>
              )}

              {/* Display Name & Bio */}
              <div className="grid gap-3 rounded-2xl border border-white/10 bg-[#171436] p-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-name-input" className="block text-[11px] font-semibold text-slate-300">
                    Display Name (2–24 chars)
                  </label>
                  <input
                    id="profile-name-input"
                    type="text"
                    maxLength={24}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="profile-bio-input" className="block text-[11px] font-semibold text-slate-300">
                    Profile Bio / Motto (max 120 chars)
                  </label>
                  <input
                    id="profile-bio-input"
                    type="text"
                    maxLength={120}
                    value={draftCustom.bio}
                    onChange={(e) => setDraftCustom((prev) => ({ ...prev, bio: e.target.value }))}
                    placeholder="Share your favorite Equestria strategy or pony..."
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Layout Controls: Avatar Position & Title Placement */}
              <div className="grid gap-3 rounded-2xl border border-white/10 bg-[#171436] p-4 sm:grid-cols-2">
                <div>
                  <div className="text-xs font-bold text-white">Avatar Alignment</div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {(['left', 'center', 'right'] as const).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => setDraftCustom((prev) => ({ ...prev, avatarPosition: pos }))}
                        className={`min-h-[38px] rounded-xl border text-xs font-semibold capitalize ${
                          draftCustom.avatarPosition === pos
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-slate-950/60 text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-bold text-white">Title Placement</div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'above_name', label: 'Above Name' },
                        { id: 'below_name', label: 'Below Name' },
                        { id: 'badge', label: 'Inline Badge' },
                      ] as const
                    ).map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => setDraftCustom((prev) => ({ ...prev, titlePlacement: pl.id }))}
                        className={`min-h-[38px] rounded-xl border px-2 text-xs font-semibold ${
                          draftCustom.titlePlacement === pl.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-slate-950/60 text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        {pl.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Profile Cosmetics Category Navigation & Search */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-[#171436] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Profile cosmetic categories">
                  {(
                    [
                      { id: 'all', label: 'All Profile Cosmetics' },
                      { id: 'banners', label: 'Banners' },
                      { id: 'frames', label: 'Frames' },
                      { id: 'patterns', label: 'Patterns' },
                      { id: 'effects', label: 'Effects' },
                      { id: 'titles', label: 'Titles' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={profileCosmeticFilter === cat.id}
                      onClick={() => setProfileCosmeticFilter(cat.id)}
                      className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold transition ${
                        profileCosmeticFilter === cat.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'border border-white/10 bg-slate-950/60 text-slate-300 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <div className="relative min-w-[160px] sm:w-52">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={profileCosmeticSearch}
                    onChange={(e) => setProfileCosmeticSearch(e.target.value)}
                    placeholder="Search banners, frames, titles..."
                    aria-label="Search profile cosmetics"
                    className="min-h-[36px] w-full rounded-lg border border-white/15 bg-slate-950 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Banner Backgrounds */}
              {(profileCosmeticFilter === 'all' || profileCosmeticFilter === 'banners') && (() => {
                void cmsTick;
                const q = profileCosmeticSearch.trim().toLowerCase();
                const visibleBanners = PROFILE_BANNERS.filter((b) => {
                  if (!isProfileCosmeticVisibleToPlayer(b, save, draftCustom.bannerId)) return false;
                  if (q && !b.label.toLowerCase().includes(q) && !b.description.toLowerCase().includes(q)) return false;
                  return true;
                });
                return (
                  <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-white">
                        Banner Backgrounds ({visibleBanners.length})
                      </h3>
                      <span className="font-mono-num text-[11px] text-amber-300">{save.bits} Bits available</span>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {visibleBanners.map((b) => {
                        const unlocked = isProfileCosmeticUnlocked(b.id, save);
                        const selected = draftCustom.bannerId === b.id;
                        const cost = b.unlockRule.bitsCost;
                        const cmsVis = getCmsBannerVisual(b.id);
                        const imgUrl = cmsVis?.imageUrl ?? b.imageUrl ?? null;
                        return (
                          <div
                            key={b.id}
                            className={`rounded-xl border p-3 transition ${
                              selected
                                ? 'border-amber-400 bg-amber-500/15'
                                : unlocked
                                  ? 'border-white/15 bg-slate-950/70'
                                  : 'border-white/10 bg-slate-950/45 opacity-85'
                            }`}
                          >
                            <div
                              className={`relative h-10 w-full overflow-hidden rounded-lg border bg-gradient-to-r ${b.gradientClass} ${b.borderColor}`}
                            >
                              {imgUrl && (
                                <img
                                  src={imgUrl}
                                  alt={b.label}
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                  className="h-full w-full object-cover opacity-90"
                                  style={{
                                    objectFit: cmsVis?.objectFit ?? 'cover',
                                    objectPosition: cmsVis?.objectPosition ?? '50% 50%',
                                  }}
                                />
                              )}
                            </div>
                            <div className="mt-2 flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-xs font-bold text-white">{b.label}</span>
                                  {b.archived && (
                                    <span className="rounded border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                                      Archived · Owned
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {b.rarity} · {unlocked ? b.description : b.unlockHint}
                                </div>
                              </div>
                              {unlocked ? (
                                <button
                                  type="button"
                                  onClick={() => setDraftCustom((prev) => ({ ...prev, bannerId: b.id }))}
                                  className={`min-h-[34px] shrink-0 rounded-lg px-3 text-[11px] font-bold ${
                                    selected
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'border border-white/15 bg-white/5 text-white hover:bg-white/10'
                                  }`}
                                >
                                  {selected ? 'Equipped' : 'Select'}
                                </button>
                              ) : (
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setDraftCustom((prev) => ({ ...prev, bannerId: b.id }))}
                                    title="Preview locked banner on card above (cannot be saved until unlocked)"
                                    className={`flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold ${
                                      selected
                                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                        : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
                                    }`}
                                  >
                                    <Eye className="h-3 w-3" />
                                    <span>{selected ? 'Previewing' : 'Preview'}</span>
                                  </button>
                                  {cost && onPurchaseCosmetic ? (
                                    <button
                                      type="button"
                                      disabled={save.bits < cost || purchasingId === b.id}
                                      onClick={() =>
                                        void handleBuyCosmeticAndSelect(b.id, () =>
                                          setDraftCustom((prev) => ({ ...prev, bannerId: b.id }))
                                        )
                                      }
                                      className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-sky-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-45"
                                    >
                                      <Coins className="h-3 w-3" />
                                      <span>{purchasingId === b.id ? '...' : `${cost}`}</span>
                                    </button>
                                  ) : (
                                    <span className="flex items-center gap-0.5 text-[10px] font-semibold text-slate-400">
                                      <Lock className="h-3 w-3" />
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })()}

              {/* Profile Frames */}
              {(profileCosmeticFilter === 'all' || profileCosmeticFilter === 'frames') && (() => {
                const q = profileCosmeticSearch.trim().toLowerCase();
                const visibleFrames = PROFILE_FRAMES.filter((fr) => {
                  if (!isProfileCosmeticVisibleToPlayer(fr, save, draftCustom.frameId)) return false;
                  if (q && !fr.label.toLowerCase().includes(q) && !fr.description.toLowerCase().includes(q)) return false;
                  return true;
                });
                return (
                  <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
                    <h3 className="font-display text-sm font-bold text-white">Avatar Frames ({visibleFrames.length})</h3>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {visibleFrames.map((fr) => {
                        const unlocked = isProfileCosmeticUnlocked(fr.id, save);
                        const selected = draftCustom.frameId === fr.id;
                        const cost = fr.unlockRule.bitsCost;
                        return (
                          <div
                            key={fr.id}
                            className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                              selected ? 'border-amber-400 bg-amber-500/15' : 'border-white/10 bg-slate-950/70'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <div className={`h-10 w-10 shrink-0 rounded-xl border bg-slate-900 ${fr.ringClass}`} />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-white">{fr.label}</div>
                                <div className="text-[10px] text-slate-400">
                                  {fr.rarity} · {unlocked ? fr.description : fr.unlockHint}
                                </div>
                              </div>
                            </div>
                            {unlocked ? (
                              <button
                                type="button"
                                onClick={() => setDraftCustom((prev) => ({ ...prev, frameId: fr.id }))}
                                className={`min-h-[34px] shrink-0 rounded-lg px-3 text-[11px] font-bold ${
                                  selected
                                    ? 'bg-amber-500 text-slate-950'
                                    : 'border border-white/15 bg-white/5 text-white hover:bg-white/10'
                                }`}
                              >
                                {selected ? 'Equipped' : 'Select'}
                              </button>
                            ) : (
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setDraftCustom((prev) => ({ ...prev, frameId: fr.id }))}
                                  className={`flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold ${
                                    selected
                                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                      : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
                                  }`}
                                >
                                  <Eye className="h-3 w-3" />
                                </button>
                                {cost && onPurchaseCosmetic ? (
                                  <button
                                    type="button"
                                    disabled={save.bits < cost || purchasingId === fr.id}
                                    onClick={() =>
                                      void handleBuyCosmeticAndSelect(fr.id, () =>
                                        setDraftCustom((prev) => ({ ...prev, frameId: fr.id }))
                                      )
                                    }
                                    className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-sky-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-45"
                                  >
                                    <Coins className="h-3 w-3" />
                                    <span>{cost}</span>
                                  </button>
                                ) : (
                                  <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })()}

              {/* Patterns & Atmospheric Effects */}
              {(profileCosmeticFilter === 'all' ||
                profileCosmeticFilter === 'patterns' ||
                profileCosmeticFilter === 'effects') && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {(profileCosmeticFilter === 'all' || profileCosmeticFilter === 'patterns') && (
                    <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-2.5">
                      <h3 className="font-display text-sm font-bold text-white">Banner Patterns</h3>
                      {PROFILE_PATTERNS.filter((pat) => {
                        if (!isProfileCosmeticVisibleToPlayer(pat, save, draftCustom.bannerPattern)) return false;
                        const q = profileCosmeticSearch.trim().toLowerCase();
                        return !q || pat.label.toLowerCase().includes(q) || pat.description.toLowerCase().includes(q);
                      }).map((pat) => {
                        const unlocked = isProfileCosmeticUnlocked(pat.id, save);
                        const selected = draftCustom.bannerPattern === pat.id;
                        const cost = pat.unlockRule.bitsCost;
                        return (
                          <div
                            key={pat.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/65 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold text-white">{pat.label}</div>
                              <div className="text-[10px] text-slate-400">
                                {unlocked ? pat.description : pat.unlockHint}
                              </div>
                            </div>
                            {unlocked ? (
                              <button
                                type="button"
                                onClick={() => setDraftCustom((prev) => ({ ...prev, bannerPattern: pat.id }))}
                                className={`min-h-[32px] shrink-0 rounded-lg px-2.5 text-[11px] font-bold ${
                                  selected ? 'bg-amber-500 text-slate-950' : 'border border-white/15 bg-white/5 text-white'
                                }`}
                              >
                                {selected ? 'Active' : 'Use'}
                              </button>
                            ) : cost && onPurchaseCosmetic ? (
                              <button
                                type="button"
                                disabled={save.bits < cost || purchasingId === pat.id}
                                onClick={() =>
                                  void handleBuyCosmeticAndSelect(pat.id, () =>
                                    setDraftCustom((prev) => ({ ...prev, bannerPattern: pat.id }))
                                  )
                                }
                                className="min-h-[32px] shrink-0 rounded-lg bg-sky-500 px-2.5 text-[11px] font-bold text-slate-950 disabled:opacity-45"
                              >
                                {cost} Bits
                              </button>
                            ) : (
                              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                            )}
                          </div>
                        );
                      })}
                    </section>
                  )}

                  {(profileCosmeticFilter === 'all' || profileCosmeticFilter === 'effects') && (
                    <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-2.5">
                      <h3 className="font-display text-sm font-bold text-white">Atmospheric Effects</h3>
                      {PROFILE_EFFECTS.filter((eff) => {
                        if (!isProfileCosmeticVisibleToPlayer(eff, save, draftCustom.bannerEffect)) return false;
                        const q = profileCosmeticSearch.trim().toLowerCase();
                        return !q || eff.label.toLowerCase().includes(q) || eff.description.toLowerCase().includes(q);
                      }).map((eff) => {
                        const unlocked = isProfileCosmeticUnlocked(eff.id, save);
                        const selected = draftCustom.bannerEffect === eff.id;
                        const cost = eff.unlockRule.bitsCost;
                        return (
                          <div
                            key={eff.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/65 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold text-white">{eff.label}</div>
                              <div className="text-[10px] text-slate-400">
                                {unlocked ? eff.description : eff.unlockHint}
                              </div>
                            </div>
                            {unlocked ? (
                              <button
                                type="button"
                                onClick={() => setDraftCustom((prev) => ({ ...prev, bannerEffect: eff.id }))}
                                className={`min-h-[32px] shrink-0 rounded-lg px-2.5 text-[11px] font-bold ${
                                  selected ? 'bg-amber-500 text-slate-950' : 'border border-white/15 bg-white/5 text-white'
                                }`}
                              >
                                {selected ? 'Active' : 'Use'}
                              </button>
                            ) : cost && onPurchaseCosmetic ? (
                              <button
                                type="button"
                                disabled={save.bits < cost || purchasingId === eff.id}
                                onClick={() =>
                                  void handleBuyCosmeticAndSelect(eff.id, () =>
                                    setDraftCustom((prev) => ({ ...prev, bannerEffect: eff.id }))
                                  )
                                }
                                className="min-h-[32px] shrink-0 rounded-lg bg-sky-500 px-2.5 text-[11px] font-bold text-slate-950 disabled:opacity-45"
                              >
                                {cost} Bits
                              </button>
                            ) : (
                              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                            )}
                          </div>
                        );
                      })}
                    </section>
                  )}
                </div>
              )}

              {/* Unlockable Titles */}
              {(profileCosmeticFilter === 'all' || profileCosmeticFilter === 'titles') && (() => {
                const q = profileCosmeticSearch.trim().toLowerCase();
                const visibleTitles = PROFILE_TITLES.filter((t) => {
                  if (!isProfileCosmeticVisibleToPlayer(t, save, draftCustom.titleId)) return false;
                  return !q || t.label.toLowerCase().includes(q) || t.description.toLowerCase().includes(q);
                });
                return (
                  <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-2.5">
                    <h3 className="font-display text-sm font-bold text-white">Profile Titles ({visibleTitles.length})</h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {visibleTitles.map((t) => {
                        const unlocked = isProfileCosmeticUnlocked(t.id, save);
                        const selected = draftCustom.titleId === t.id;
                        const cost = t.unlockRule.bitsCost;
                        return (
                          <div
                            key={t.id}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                              selected ? 'border-amber-400 bg-amber-500/15' : 'border-white/10 bg-slate-950/65'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold text-amber-200">{t.label}</div>
                              <div className="text-[10px] text-slate-400">
                                {unlocked ? t.description : t.unlockHint}
                              </div>
                            </div>
                            {unlocked ? (
                              <button
                                type="button"
                                onClick={() => setDraftCustom((prev) => ({ ...prev, titleId: t.id }))}
                                className={`min-h-[32px] shrink-0 rounded-lg px-2.5 text-[11px] font-bold ${
                                  selected ? 'bg-amber-500 text-slate-950' : 'border border-white/15 bg-white/5 text-white'
                                }`}
                              >
                                {selected ? 'Equipped' : 'Equip'}
                              </button>
                            ) : cost && onPurchaseCosmetic ? (
                              <button
                                type="button"
                                disabled={save.bits < cost || purchasingId === t.id}
                                onClick={() =>
                                  void handleBuyCosmeticAndSelect(t.id, () =>
                                    setDraftCustom((prev) => ({ ...prev, titleId: t.id }))
                                  )
                                }
                                className="min-h-[32px] shrink-0 rounded-lg bg-sky-500 px-2.5 text-[11px] font-bold text-slate-950 disabled:opacity-45"
                              >
                                {cost} Bits
                              </button>
                            ) : (
                              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })()}

              {/* Featured Deck, Achievements Showcase, Featured Cards */}
              <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-4">
                <div>
                  <label htmlFor="featured-deck-select" className="block font-display text-sm font-bold text-white">
                    Featured Deck on Profile
                  </label>
                  <select
                    id="featured-deck-select"
                    value={draftCustom.featuredDeckId ?? ''}
                    onChange={(e) =>
                      setDraftCustom((prev) => ({ ...prev, featuredDeckId: e.target.value || null }))
                    }
                    className="mt-1.5 min-h-[40px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
                  >
                    <option value="">Default Active Deck</option>
                    {save.decks.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.mainDeckIds.length} cards)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-white">
                    Featured Achievements ({draftCustom.featuredAchievementIds.length}/4)
                  </div>
                  {earnedAchievementsSelf.length === 0 ? (
                    <div className="text-xs text-slate-400">
                      Win matches, open packs, or explore locations to earn achievements to pin here.
                    </div>
                  ) : (
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {earnedAchievementsSelf.map((ach) => {
                        const checked = draftCustom.featuredAchievementIds.includes(ach.id);
                        return (
                          <button
                            key={ach.id}
                            type="button"
                            onClick={() => toggleFeaturedAchievement(ach.id)}
                            className={`flex min-h-[38px] items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left text-xs ${
                              checked
                                ? 'border-amber-400 bg-amber-500/20 text-white'
                                : 'border-white/10 bg-slate-950/60 text-slate-300'
                            }`}
                          >
                            <span className="truncate font-semibold">{ach.title}</span>
                            {checked && <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-white">
                      Featured Owned Cards ({draftCustom.featuredCardIds.length}/4)
                    </div>
                    <input
                      type="text"
                      value={cardSearch}
                      onChange={(e) => setCardSearch(e.target.value)}
                      placeholder="Filter owned cards..."
                      className="min-h-[34px] rounded-lg border border-white/15 bg-slate-950 px-2.5 text-xs text-white placeholder:text-slate-500"
                    />
                  </div>
                  {ownedCardChoices.length === 0 ? (
                    <div className="text-xs text-slate-400">No matching owned cards in collection.</div>
                  ) : (
                    <div className="grid max-h-52 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
                      {ownedCardChoices.map(({ card }) => {
                        const selected = draftCustom.featuredCardIds.includes(card.id);
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => toggleFeaturedCard(card.id)}
                            className={`flex items-center gap-2 rounded-xl border p-1.5 text-left text-[11px] ${
                              selected
                                ? 'border-sky-400 bg-sky-500/20 text-white'
                                : 'border-white/10 bg-slate-950/65 text-slate-300 hover:bg-white/5'
                            }`}
                          >
                            <CardThumbnail card={card} customImages={customImages} size="xs" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-bold">{card.name}</div>
                              <div className="font-mono-num text-[10px] text-amber-300">{card.cardNumber}</div>
                            </div>
                            {selected && <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: PRIVACY & SAFETY (OWN PROFILE ONLY)                      */}
          {/* =============================================================== */}
          {isSelf && activeTab === 'privacy' && (
            <div className="space-y-4">
              {onSetManualAway && isSignedIn && (
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#171436] p-4">
                  <div>
                    <div className="text-sm font-bold text-white">Live Presence Status</div>
                    <div className="text-xs text-slate-400">
                      Appear Away to friends even while browsing menus. Returning to a duel clears this automatically.
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSetManualAway(false)}
                      className={`min-h-[38px] rounded-xl px-3.5 text-xs font-bold ${
                        !isManualAway
                          ? 'bg-emerald-500 text-slate-950'
                          : 'border border-white/15 bg-white/5 text-slate-300'
                      }`}
                    >
                      Online
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetManualAway(true)}
                      className={`min-h-[38px] rounded-xl px-3.5 text-xs font-bold ${
                        isManualAway
                          ? 'bg-amber-400 text-slate-950'
                          : 'border border-white/15 bg-white/5 text-slate-300'
                      }`}
                    >
                      Away
                    </button>
                  </div>
                </section>
              )}

              <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-4">
                <h3 className="font-display text-base font-bold text-white">Social Privacy Controls</h3>

                <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/65 p-3">
                  <div>
                    <div className="text-xs font-bold text-white">Show Online &amp; Activity Status</div>
                    <div className="text-[11px] text-slate-400">
                      When disabled, other players see “Status Hidden” instead of your live room or match activity.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draftPrivacy.showOnlineStatus}
                    onChange={(e) =>
                      setDraftPrivacy((prev) => ({ ...prev, showOnlineStatus: e.target.checked }))
                    }
                    className="h-5 w-5 accent-amber-400"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-white">Profile Showcase Visibility</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'public', label: 'Public' },
                        { id: 'friends', label: 'Friends Only' },
                        { id: 'private', label: 'Private' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setDraftPrivacy((prev) => ({ ...prev, profileVisibility: opt.id }))
                        }
                        className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                          draftPrivacy.profileVisibility === opt.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-slate-950/60 text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-white">Incoming Friend Requests</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftPrivacy((prev) => ({ ...prev, allowFriendRequests: 'everyone' }))
                      }
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                        draftPrivacy.allowFriendRequests === 'everyone'
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-white/10 bg-slate-950/60 text-slate-300'
                      }`}
                    >
                      Allow From Everyone
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftPrivacy((prev) => ({ ...prev, allowFriendRequests: 'none' }))
                      }
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                        draftPrivacy.allowFriendRequests === 'none'
                          ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                          : 'border-white/10 bg-slate-950/60 text-slate-300'
                      }`}
                    >
                      Disable New Requests
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSavePrivacyClick()}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  <Shield className="h-4 w-4" />
                  <span>{busy ? 'Saving...' : 'Save Privacy Preferences'}</span>
                </button>

                {privacyFeedback && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      privacyFeedback.ok
                        ? 'border-emerald-400/40 bg-emerald-950/35 text-emerald-200'
                        : 'border-rose-400/40 bg-rose-950/35 text-rose-200'
                    }`}
                  >
                    {privacyFeedback.text}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                  <ShieldBan className="h-4 w-4 text-rose-300" />
                  <span>Blocked Players ({blockedUsers.length})</span>
                </div>
                {blockedUsers.length === 0 ? (
                  <p className="text-xs text-slate-400">You have not blocked any players.</p>
                ) : (
                  <div className="space-y-2">
                    {blockedUsers.map((bu) => (
                      <div
                        key={bu.userId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-semibold text-white">{bu.displayName}</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction(() => onUnblockUser(bu.userId))}
                          className="min-h-[34px] rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
