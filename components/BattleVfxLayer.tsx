import React from 'react';
import { ElementalThemeId, ELEMENTAL_THEMES } from '../game/cardTheme';

export type BattleVfxKind =
  | 'contact_clash'
  | 'summon_land'
  | 'ability_pulse'
  | 'event_cast'
  | 'story_promote'
  | 'plan_intervene'
  | 'retire_dissolve';

export interface BattleVfxEvent {
  id: string;
  kind: BattleVfxKind;
  x: number;
  y: number;
  theme?: ElementalThemeId;
  secondaryTheme?: ElementalThemeId;
  label?: string;
}

interface BattleVfxLayerProps {
  events: BattleVfxEvent[];
  reducedMotion: boolean;
}

const SPARK_OFFSETS: ReadonlyArray<{ tx: string; ty: string; delay: string; size: number }> = [
  { tx: '-38px', ty: '-30px', delay: '0ms', size: 6 },
  { tx: '36px', ty: '-34px', delay: '20ms', size: 7 },
  { tx: '-44px', ty: '14px', delay: '35ms', size: 5 },
  { tx: '42px', ty: '16px', delay: '15ms', size: 6 },
  { tx: '0px', ty: '-46px', delay: '25ms', size: 7 },
  { tx: '0px', ty: '42px', delay: '40ms', size: 5 },
  { tx: '-24px', ty: '36px', delay: '30ms', size: 6 },
  { tx: '26px', ty: '-40px', delay: '10ms', size: 5 },
];

export const BattleVfxLayer: React.FC<BattleVfxLayerProps> = ({ events, reducedMotion }) => {
  if (events.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[55] overflow-hidden" aria-hidden="true">
      {events.map((ev) => {
        const primary = ELEMENTAL_THEMES[ev.theme ?? 'harmony'];
        const secondary = ELEMENTAL_THEMES[ev.secondaryTheme ?? ev.theme ?? 'harmony'];

        if (reducedMotion) {
          return (
            <div
              key={ev.id}
              style={{ left: ev.x, top: ev.y, borderColor: primary.sparkPrimary }}
              className="absolute h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 opacity-60 transition-opacity duration-300"
            />
          );
        }

        const isClash = ev.kind === 'contact_clash';
        const isStory = ev.kind === 'story_promote';
        const isIntervene = ev.kind === 'plan_intervene';
        const isRetire = ev.kind === 'retire_dissolve';

        const ringColor = isIntervene
          ? '#fb7185'
          : isStory
            ? '#fbbf24'
            : isRetire
              ? '#94a3b8'
              : primary.sparkPrimary;

        const secondaryColor = isClash
          ? secondary.sparkPrimary
          : isStory
            ? '#fde68a'
            : primary.sparkSecondary;

        return (
          <div key={ev.id} style={{ left: ev.x, top: ev.y }} className="absolute">
            {/* Primary Shockwave Ring */}
            <div
              style={{
                borderColor: ringColor,
                boxShadow: `0 0 18px ${ringColor}`,
                animation: 'vfx-ring-expand 460ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
              }}
              className={`absolute rounded-full border-2 ${
                isClash || isStory ? 'h-24 w-24' : 'h-16 w-16'
              }`}
            />

            {/* Dual Clash Beam */}
            {isClash && (
              <div
                style={{
                  background: `linear-gradient(180deg, ${secondaryColor}, #ffffff 50%, ${ringColor})`,
                  boxShadow: `0 0 22px ${ringColor}`,
                  animation: 'vfx-beam-flash 420ms ease-out forwards',
                }}
                className="absolute h-28 w-1.5 rounded-full"
              />
            )}

            {/* Elemental Particles */}
            {SPARK_OFFSETS.map((sp, idx) => {
              const color = idx % 2 === 0 ? ringColor : secondaryColor;
              return (
                <span
                  key={idx}
                  style={
                    {
                      width: sp.size,
                      height: sp.size,
                      backgroundColor: color,
                      boxShadow: `0 0 10px ${color}`,
                      '--tx': sp.tx,
                      '--ty': sp.ty,
                      animation: `vfx-spark-fly 480ms cubic-bezier(0.16, 1, 0.3, 1) ${sp.delay} forwards`,
                    } as React.CSSProperties
                  }
                  className="absolute rounded-full"
                />
              );
            })}

            {/* Optional Subtle Floating Callout */}
            {ev.label && (
              <div
                style={{
                  color: '#fff',
                  textShadow: `0 2px 10px ${ringColor}`,
                  animation: 'turn-banner-in 900ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
                }}
                className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/75 px-2 py-0.5 font-display text-[11px] font-bold tracking-wide"
              >
                {ev.label}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

const AMBIENT_MOTES: ReadonlyArray<{ left: string; top: string; size: number; dur: string; delay: string; color: string }> = [
  { left: '12%', top: '28%', size: 4, dur: '8.5s', delay: '0s', color: '#fde68a' },
  { left: '27%', top: '62%', size: 3, dur: '10.2s', delay: '1.4s', color: '#c4b5fd' },
  { left: '44%', top: '22%', size: 4, dur: '9.4s', delay: '2.8s', color: '#7dd3fc' },
  { left: '61%', top: '70%', size: 3, dur: '11s', delay: '0.7s', color: '#f9a8d4' },
  { left: '78%', top: '34%', size: 4, dur: '8.8s', delay: '3.2s', color: '#fde68a' },
  { left: '88%', top: '58%', size: 3, dur: '10.6s', delay: '1.9s', color: '#a5f3fc' },
  { left: '18%', top: '76%', size: 3, dur: '9.8s', delay: '4.1s', color: '#c4b5fd' },
  { left: '69%', top: '18%', size: 4, dur: '9.1s', delay: '2.1s', color: '#6ee7b7' },
];

export const ArenaAmbientMotes: React.FC<{ reducedMotion: boolean }> = ({ reducedMotion }) => {
  if (reducedMotion) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {AMBIENT_MOTES.map((m, idx) => (
        <span
          key={idx}
          style={
            {
              left: m.left,
              top: m.top,
              width: m.size,
              height: m.size,
              backgroundColor: m.color,
              boxShadow: `0 0 8px ${m.color}`,
              '--mote-dur': m.dur,
              '--mote-delay': m.delay,
            } as React.CSSProperties
          }
          className="ambient-mote absolute rounded-full opacity-0"
        />
      ))}
    </div>
  );
};

const VICTORY_SPARKLES: ReadonlyArray<{ left: string; delay: string; dur: string; drift: string; color: string }> = [
  { left: '10%', delay: '0s', dur: '2.9s', drift: '18px', color: '#fbbf24' },
  { left: '22%', delay: '0.4s', dur: '3.3s', drift: '-22px', color: '#f472b6' },
  { left: '34%', delay: '0.9s', dur: '2.7s', drift: '14px', color: '#38bdf8' },
  { left: '48%', delay: '0.2s', dur: '3.1s', drift: '-16px', color: '#fde047' },
  { left: '62%', delay: '0.7s', dur: '2.8s', drift: '20px', color: '#c084fc' },
  { left: '75%', delay: '1.1s', dur: '3.4s', drift: '-18px', color: '#34d399' },
  { left: '88%', delay: '0.5s', dur: '3.0s', drift: '12px', color: '#fbbf24' },
];

export const VictoryCelebrationOverlay: React.FC<{ reducedMotion: boolean }> = ({ reducedMotion }) => {
  if (reducedMotion) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-44 overflow-hidden rounded-t-2xl" aria-hidden="true">
      {VICTORY_SPARKLES.map((s, idx) => (
        <span
          key={idx}
          style={
            {
              left: s.left,
              top: 8,
              backgroundColor: s.color,
              boxShadow: `0 0 10px ${s.color}`,
              '--sp-delay': s.delay,
              '--sp-dur': s.dur,
              '--drift-x': s.drift,
            } as React.CSSProperties
          }
          className="victory-sparkle absolute h-2 w-2 rounded-sm opacity-0"
        />
      ))}
    </div>
  );
};
