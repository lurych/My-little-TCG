import React, { useEffect, useState } from 'react';
import { Bell, MapPin, Palette, Sparkles, Users } from 'lucide-react';
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  getProfileBannerSpec,
  getProfileFrameSpec,
  getProfileTitleSpec,
} from '../data/cosmetics/profileCosmetics';
import { getCmsBannerVisual } from '../game/cmsRuntimeRegistry';
import type { PonyAvatar, ProfileCustomization } from '../types/rpg';
import type { PlayerPresenceInfo, PlayerPresenceStatus } from '../types/social';
import { PonyAvatarSvg } from './PonyAvatarSvg';
import { EQUESTRIA_THEME_ART, EquestriaCornerFiligree } from './EquestriaThemeDecor';

export interface PlayerBannerCardProps {
  displayName: string;
  publicTag?: string;
  avatar?: PonyAvatar | null;
  level: number;
  ponyTypeLabel?: string;
  bits?: number;
  xp?: number;
  xpNeeded?: number;
  locationLabel?: string;
  presence?: PlayerPresenceInfo;
  customization?: ProfileCustomization | null;
  mutualFriendsCount?: number;
  isSelf?: boolean;
  unreadNotificationsCount?: number;
  reducedMotion?: boolean;
  onOpenProfile?: () => void;
  onCustomize?: () => void;
  onOpenNotifications?: () => void;
  rightActions?: React.ReactNode;
}

export function getPresenceDotClass(status?: PlayerPresenceStatus): string {
  if (status === 'online') return 'bg-emerald-400';
  if (status === 'in_lobby') return 'bg-amber-400';
  if (status === 'searching_match') return 'bg-sky-400';
  if (status === 'in_match') return 'bg-rose-400';
  if (status === 'spectating') return 'bg-violet-400';
  if (status === 'away') return 'bg-amber-200/75';
  return 'bg-slate-500';
}

export function getPresenceLabelClass(status?: PlayerPresenceStatus): string {
  if (status === 'online') return 'text-emerald-300';
  if (status === 'in_lobby') return 'text-amber-300';
  if (status === 'searching_match') return 'text-sky-300';
  if (status === 'in_match') return 'text-rose-300';
  if (status === 'spectating') return 'text-violet-300';
  if (status === 'away') return 'text-amber-200/80';
  return 'text-slate-400';
}

export const PlayerBannerCard: React.FC<PlayerBannerCardProps> = ({
  displayName,
  publicTag,
  avatar,
  level,
  ponyTypeLabel,
  bits,
  xp,
  xpNeeded,
  locationLabel,
  presence,
  customization: rawCustomization,
  mutualFriendsCount = 0,
  isSelf = false,
  unreadNotificationsCount = 0,
  reducedMotion = false,
  onOpenProfile,
  onCustomize,
  onOpenNotifications,
  rightActions,
}) => {
  const custom = rawCustomization ?? DEFAULT_PROFILE_CUSTOMIZATION;
  const banner = getProfileBannerSpec(custom.bannerId);
  const cmsBannerVisual = getCmsBannerVisual(custom.bannerId);
  const resolvedBannerImageUrl =
    cmsBannerVisual?.imageUrl ??
    banner.imageUrl ??
    EQUESTRIA_THEME_ART.homeHeroBanner;
  const isDefaultThemeBackdrop = !cmsBannerVisual?.imageUrl && !banner.imageUrl;
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  useEffect(() => {
    setBannerImgFailed(false);
  }, [resolvedBannerImageUrl]);

  const frame = getProfileFrameSpec(custom.frameId);
  const titleSpec = getProfileTitleSpec(custom.titleId);

  const avatarSize = custom.avatarPosition === 'center' ? 84 : 88;
  const isCenter = custom.avatarPosition === 'center';
  const isRight = custom.avatarPosition === 'right';

  const xpPercent =
    typeof xp === 'number' && typeof xpNeeded === 'number' && xpNeeded > 0
      ? Math.min(100, Math.round((xp / xpNeeded) * 100))
      : null;

  const titleEl = (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${
        custom.titlePlacement === 'badge'
          ? 'border-amber-300/45 bg-amber-500/15 text-amber-200'
          : 'border-white/15 bg-slate-950/60 text-amber-300'
      }`}
    >
      <Sparkles className="h-3 w-3 shrink-0" />
      <span>{titleSpec.label}</span>
    </span>
  );

  const renderPatternLayer = () => {
    if (custom.bannerPattern === 'none') return null;
    if (custom.bannerPattern === 'starfield') {
      return (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
          aria-hidden="true"
          preserveAspectRatio="none"
          viewBox="0 0 600 200"
        >
          <circle cx="48" cy="36" r="1.8" fill={banner.accentColor} />
          <circle cx="142" cy="24" r="1.2" fill="#ffffff" />
          <circle cx="218" cy="54" r="1.6" fill={banner.accentColor} />
          <circle cx="342" cy="30" r="1.4" fill="#ffffff" />
          <circle cx="448" cy="48" r="2" fill={banner.accentColor} />
          <circle cx="534" cy="26" r="1.5" fill="#ffffff" />
          <circle cx="96" cy="146" r="1.5" fill="#ffffff" />
          <circle cx="286" cy="162" r="1.8" fill={banner.accentColor} />
          <circle cx="496" cy="142" r="1.4" fill="#ffffff" />
          <path
            d="M48 36 L142 24 L218 54 M342 30 L448 48 L534 26"
            stroke={banner.accentColor}
            strokeWidth="0.6"
            strokeOpacity="0.4"
            fill="none"
          />
        </svg>
      );
    }
    if (custom.bannerPattern === 'filigree') {
      return (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
          aria-hidden="true"
          preserveAspectRatio="none"
          viewBox="0 0 600 200"
        >
          <path
            d="M12 46 Q12 12 46 12 M588 46 Q588 12 554 12 M12 154 Q12 188 46 188 M588 154 Q588 188 554 188"
            stroke={banner.accentColor}
            strokeWidth="2.2"
            fill="none"
          />
          <circle cx="32" cy="32" r="4" stroke={banner.accentColor} strokeWidth="1" fill="none" />
          <circle cx="568" cy="32" r="4" stroke={banner.accentColor} strokeWidth="1" fill="none" />
        </svg>
      );
    }
    if (custom.bannerPattern === 'diamonds') {
      return (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
          aria-hidden="true"
          viewBox="0 0 600 200"
          preserveAspectRatio="none"
        >
          <defs>
            <pattern id="banner-diamonds" width="32" height="32" patternUnits="userSpaceOnUse">
              <path
                d="M16 2 L30 16 L16 30 L2 16 Z"
                fill="none"
                stroke={banner.accentColor}
                strokeWidth="0.7"
                strokeOpacity="0.45"
              />
            </pattern>
          </defs>
          <rect width="600" height="200" fill="url(#banner-diamonds)" />
        </svg>
      );
    }
    // waves
    return (
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
        aria-hidden="true"
        viewBox="0 0 600 200"
        preserveAspectRatio="none"
      >
        <path
          d="M0 130 Q150 92 300 130 T600 130"
          fill="none"
          stroke={banner.accentColor}
          strokeWidth="1.4"
        />
        <path
          d="M0 155 Q150 118 300 155 T600 155"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
      </svg>
    );
  };

  const renderEffectLayer = () => {
    if (custom.bannerEffect === 'none') return null;
    if (custom.bannerEffect === 'shimmer') {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background: `linear-gradient(115deg, transparent 30%, ${banner.glowColor} 50%, transparent 72%)`,
          }}
        />
      );
    }
    if (custom.bannerEffect === 'aurora') {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-10 -top-12 h-36 opacity-50 blur-2xl"
          style={{
            background: `radial-gradient(ellipse at 35% 45%, ${banner.accentColor}55, transparent 60%), radial-gradient(ellipse at 72% 40%, #38bdf844, transparent 62%)`,
          }}
        />
      );
    }
    // sparkles / petals: crisp GPU-composited motes respecting reduced-motion
    const isPetals = custom.bannerEffect === 'petals';
    const motes = [
      { left: '12%', top: '72%', delay: '0s', dur: '7s' },
      { left: '28%', top: '60%', delay: '1.6s', dur: '8.2s' },
      { left: '46%', top: '76%', delay: '0.8s', dur: '6.8s' },
      { left: '66%', top: '68%', delay: '2.1s', dur: '7.5s' },
      { left: '84%', top: '74%', delay: '1.1s', dur: '8.5s' },
    ];
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {motes.map((m, idx) => (
          <span
            key={idx}
            className={reducedMotion ? 'absolute rounded-full opacity-50' : 'ambient-mote absolute rounded-full'}
            style={
              {
                left: m.left,
                top: m.top,
                width: isPetals ? '8px' : '5px',
                height: isPetals ? '5px' : '5px',
                backgroundColor: isPetals ? '#fbcfe8' : banner.accentColor,
                boxShadow: `0 0 8px ${banner.accentColor}`,
                '--mote-delay': m.delay,
                '--mote-dur': m.dur,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    );
  };

  const avatarNode = (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border bg-slate-950/90 p-1 transition-transform ${
        frame.ringClass
      } ${frame.glowClass} ${onOpenProfile ? 'group-hover:scale-[1.03]' : ''}`}
      style={{ width: avatarSize + 10, height: avatarSize + 10 }}
    >
      {/* Ornate corner flourishes for higher-tier frames */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1 top-1 h-2 w-2 rounded-tl border-l border-t opacity-75"
        style={{ borderColor: frame.cornerColor }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-1 top-1 h-2 w-2 rounded-tr border-r border-t opacity-75"
        style={{ borderColor: frame.cornerColor }}
      />
      {avatar ? (
        <PonyAvatarSvg avatar={avatar} size={avatarSize} />
      ) : (
        <span className="font-display text-2xl font-bold text-amber-300">
          {displayName[0]?.toUpperCase() || '?'}
        </span>
      )}
      {presence && (
        <span
          title={presence.activityLabel}
          aria-label={presence.activityLabel}
          className={`absolute bottom-1.5 right-1.5 h-3.5 w-3.5 rounded-full border-2 border-[#0f0d22] ${getPresenceDotClass(
            presence.status
          )}`}
        />
      )}
    </div>
  );

  const identityText = (
    <div className={`min-w-0 flex-1 ${isCenter ? 'flex flex-col items-center text-center' : isRight ? 'sm:text-right' : ''}`}>
      <div
        className={`flex flex-wrap items-center gap-2 ${
          isCenter ? 'justify-center' : isRight ? 'sm:justify-end' : ''
        }`}
      >
        {locationLabel && (
          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{locationLabel}</span>
          </div>
        )}
        {presence && (
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${getPresenceLabelClass(
              presence.status
            )}`}
          >
            <span className={`h-2 w-2 rounded-full ${getPresenceDotClass(presence.status)}`} aria-hidden="true" />
            <span>{presence.activityLabel}</span>
          </span>
        )}
        {custom.titlePlacement === 'above_name' && titleEl}
      </div>

      <div
        className={`mt-1 flex flex-wrap items-center gap-2 ${
          isCenter ? 'justify-center' : isRight ? 'sm:justify-end' : ''
        }`}
      >
        <h2 className="truncate font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {displayName}
        </h2>
        {publicTag && (
          <span className="rounded-md border border-white/15 bg-slate-950/65 px-2 py-0.5 font-mono-num text-[11px] font-medium text-sky-200">
            {publicTag}
          </span>
        )}
        {custom.titlePlacement === 'badge' && titleEl}
      </div>

      {custom.titlePlacement === 'below_name' && <div className="mt-1">{titleEl}</div>}

      <div
        className={`mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-200 ${
          isCenter ? 'justify-center' : isRight ? 'sm:justify-end' : ''
        }`}
      >
        <span>
          Level <span className="font-mono-num font-bold text-white">{level}</span>
          {ponyTypeLabel ? ` ${ponyTypeLabel}` : ''}
        </span>
        {typeof bits === 'number' && (
          <>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="font-mono-num font-semibold text-amber-300">{bits} Bits</span>
          </>
        )}
        {typeof xp === 'number' && typeof xpNeeded === 'number' && (
          <>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="font-mono-num text-sky-300">
              {xp}/{xpNeeded} XP
            </span>
          </>
        )}
        {mutualFriendsCount > 0 && !isSelf && (
          <>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-sky-200">
              <Users className="h-3 w-3" />
              <span>
                {mutualFriendsCount} Mutual Friend{mutualFriendsCount === 1 ? '' : 's'}
              </span>
            </span>
          </>
        )}
      </div>

      {xpPercent !== null && (
        <div
          className={`mt-2 h-2 w-60 max-w-full overflow-hidden rounded-full border border-amber-200/25 bg-[#120b2c]/85 ${
            isCenter ? 'mx-auto' : isRight ? 'sm:ml-auto' : ''
          }`}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-300 via-fuchsia-300 to-sky-300"
            style={{ width: `${Math.max(4, xpPercent)}%` }}
          />
        </div>
      )}

      {custom.bio && (
        <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-200/90 italic">
          “{custom.bio}”
        </p>
      )}
    </div>
  );

  const identityBlock = (
    <div
      className={`flex min-w-0 flex-1 gap-4 ${
        isCenter
          ? 'flex-col items-center'
          : isRight
            ? 'flex-col sm:flex-row-reverse sm:items-center'
            : 'flex-col sm:flex-row sm:items-center'
      }`}
    >
      {onOpenProfile ? (
        <button
          type="button"
          onClick={onOpenProfile}
          className="group shrink-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-2xl"
          title="Open Player Profile"
        >
          {avatarNode}
        </button>
      ) : (
        avatarNode
      )}

      {onOpenProfile ? (
        <button
          type="button"
          onClick={onOpenProfile}
          className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-xl"
        >
          {identityText}
        </button>
      ) : (
        identityText
      )}
    </div>
  );

  return (
    <section
      className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-4 shadow-2xl sm:p-6 ${banner.gradientClass} ${banner.borderColor}`}
      style={{ boxShadow: `0 22px 46px -18px ${banner.glowColor}, inset 0 1px 0 rgba(255, 244, 212, 0.18)` }}
    >
      {/* Published CMS custom banner artwork OR Canterlot Royal Storybook backdrop */}
      {resolvedBannerImageUrl && !bannerImgFailed && (
        <img
          src={resolvedBannerImageUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBannerImgFailed(true)}
          className={`pointer-events-none absolute inset-0 h-full w-full ${
            isDefaultThemeBackdrop ? 'opacity-45' : 'opacity-80'
          }`}
          style={{
            objectFit: cmsBannerVisual?.objectFit ?? 'cover',
            objectPosition: cmsBannerVisual?.objectPosition ?? (isDefaultThemeBackdrop ? '50% 42%' : '50% 50%'),
          }}
        />
      )}
      {/* Pattern & atmospheric effect overlays */}
      {renderPatternLayer()}
      {renderEffectLayer()}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${
          isDefaultThemeBackdrop
            ? 'bg-gradient-to-r from-[#130a2f]/86 via-[#1a1040]/58 to-[#130a2f]/82'
            : 'bg-gradient-to-r from-slate-950/55 via-slate-950/25 to-slate-950/55'
        }`}
      />
      {/* Fantasy frame filigree top border bar & corners */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-0 h-[2px] opacity-75"
        style={{ background: `linear-gradient(90deg, transparent, ${banner.accentColor}, transparent)` }}
      />
      <EquestriaCornerFiligree />

      <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        {identityBlock}

        {(onOpenNotifications || onCustomize || rightActions) && (
          <div className="flex flex-col gap-2.5 lg:items-end shrink-0">
            {(onOpenNotifications || onCustomize) && (
              <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                {onOpenNotifications && (
                  <button
                    type="button"
                    onClick={onOpenNotifications}
                    aria-label={
                      unreadNotificationsCount > 0
                        ? `Open notifications (${unreadNotificationsCount} unread)`
                        : 'Open notifications'
                    }
                    className="relative flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/70 px-3 text-xs font-semibold text-slate-100 hover:border-amber-300/45 hover:bg-slate-900"
                  >
                    <Bell className="h-3.5 w-3.5 text-amber-300" />
                    <span>Notifications</span>
                    {unreadNotificationsCount > 0 && (
                      <span className="flex h-5 min-w-[20px] items-center justify-center rounded-md bg-rose-500 px-1.5 font-mono-num text-[10px] font-bold text-white">
                        {unreadNotificationsCount}
                      </span>
                    )}
                  </button>
                )}
                {onCustomize && (
                  <button
                    type="button"
                    onClick={onCustomize}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300/40 bg-slate-950/70 px-3 text-xs font-semibold text-amber-200 hover:border-amber-300 hover:bg-amber-500/15"
                  >
                    <Palette className="h-3.5 w-3.5" />
                    <span>Customize Banner</span>
                  </button>
                )}
              </div>
            )}
            {rightActions}
          </div>
        )}
      </div>
    </section>
  );
};
