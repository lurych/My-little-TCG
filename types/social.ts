import type { PonyAvatar, ProfileCustomization, SocialPrivacySettings } from './rpg.ts';

export type PlayerPresenceStatus =
  | 'online'
  | 'away'
  | 'in_lobby'
  | 'searching_match'
  | 'in_match'
  | 'spectating'
  | 'offline';

export interface PlayerPresenceInfo {
  status: PlayerPresenceStatus;
  activityLabel: string;
  updatedAt: number;
  roomCode?: string;
}

export type FriendshipRelationStatus =
  | 'self'
  | 'friends'
  | 'incoming_pending'
  | 'outgoing_pending'
  | 'blocked_by_me'
  | 'blocked_me'
  | 'none';

export interface PublicAchievementSummary {
  id: string;
  title: string;
  description: string;
  unlockedAt: number;
}

export interface PublicCardShowcaseItem {
  id: string;
  name: string;
  cardNumber: string;
  rarity: string;
  setCode: string;
  cardType: string;
}

export interface PublicDeckShowcase {
  id: string;
  name: string;
  mainCharacterId: string;
  mainDeckCount: number;
  sleeveId?: string;
}

export interface PublicCosmeticsSummary {
  accessoryLabel: string;
  outfitLabel: string;
  capeLabel: string;
  neckwearLabel: string;
  ornamentLabel: string;
  maneLabel?: string;
  tailLabel?: string;
  skinLabel: string;
  sleeveName: string;
}

export interface PublicCompetitiveSummary {
  currentElo: number;
  peakElo: number;
  rankTierName: string;
  rankTierColorHex: string;
  peakRankTierName: string;
  seasonName: string;
  seasonWins: number;
  seasonLosses: number;
  mpMatches: number;
  mpWins: number;
  mpLosses: number;
  mpDraws: number;
  mpWinRate: number;
  currentWinStreak: number;
  currentLossStreak: number;
  bestWinStreak: number;
  favouriteDeckName: string | null;
  favouriteCardId: string | null;
  favouriteCardName: string | null;
  tournamentsEntered: number;
  tournamentsWon: number;
  recentMatches?: Array<{
    matchId: string;
    mode: string;
    won: boolean | null;
    opponentName: string;
    eloDelta?: number;
    durationSec: number;
    endedAt: number;
    deckName: string;
  }>;
}

export interface PublicPlayerProfile {
  userId: string;
  displayName: string;
  publicTag: string;
  avatar: PonyAvatar | null;
  level: number;
  xp?: number;
  xpNext?: number;
  titleLabel?: string;
  customization?: ProfileCustomization;
  privacyRestricted?: boolean;
  canReceiveFriendRequests?: boolean;
  mutualFriendsCount?: number;
  mutualFriendsPreview?: Array<{ userId: string; displayName: string; avatar: PonyAvatar | null }>;
  stats: {
    matchesPlayed: number;
    matchesWon: number;
    winRate: number;
    elo: number;
    activeCompanionId?: string | null;
    uniqueCardsCollected?: number;
    totalCardsCollected?: number;
    collectionCompletionPct?: number;
    completedQuestsCount?: number;
    unlockedAchievementsCount?: number;
    unlockedCosmeticsCount?: number;
  };
  competitive?: PublicCompetitiveSummary;
  unlockedAchievements?: PublicAchievementSummary[];
  featuredAchievements?: PublicAchievementSummary[];
  featuredCards?: PublicCardShowcaseItem[];
  featuredDeck?: PublicDeckShowcase | null;
  equippedCosmetics?: PublicCosmeticsSummary;
  presence: PlayerPresenceInfo;
  friendshipStatus: FriendshipRelationStatus;
  pendingRequestId?: string;
  createdAt: number;
  privacy?: SocialPrivacySettings;
}

export interface FriendRequestEntry {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: number;
  respondedAt?: number;
  profile: PublicPlayerProfile;
}

export interface FriendEntry {
  friendshipId: string;
  since: number;
  isFavorite?: boolean;
  profile: PublicPlayerProfile;
}

export type MatchInviteStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'cancelled';

export interface MatchInviteRecord {
  id: string;
  fromUserId: string;
  toUserId: string;
  roomCode: string;
  status: MatchInviteStatus;
  createdAt: number;
  expiresAt: number;
  respondedAt?: number;
  fromProfile?: PublicPlayerProfile;
  toProfile?: PublicPlayerProfile;
}

export type SocialNotificationKind =
  | 'friend_request'
  | 'friend_accepted'
  | 'match_invite'
  | 'invite_accepted'
  | 'invite_declined'
  | 'invite_expired'
  | 'friend_online'
  | 'friend_in_match'
  | 'system_reward';

export interface SocialNotification {
  id: string;
  kind: SocialNotificationKind;
  title: string;
  message: string;
  createdAt: number;
  read: boolean;
  dedupKey?: string;
  userId?: string;
  roomCode?: string;
  inviteId?: string;
  requestId?: string;
  avatar?: Partial<PonyAvatar> | null;
}

export interface SocialStateSnapshot {
  friends: FriendEntry[];
  incomingRequests: FriendRequestEntry[];
  outgoingRequests: FriendRequestEntry[];
  incomingInvites: MatchInviteRecord[];
  outgoingInvites: MatchInviteRecord[];
  blockedUsers: Array<{ userId: string; displayName: string; blockedAt: number }>;
  notifications?: SocialNotification[];
  unreadNotificationsCount?: number;
  myPresence: PlayerPresenceInfo;
  privacy?: SocialPrivacySettings;
}
