import { useMemo } from 'react';
import type { MoonBackgroundId, ThemeMode } from '../types/vexx';
import { getMoonBackgroundOption } from '../utils/config';

interface MoonBackdropProps {
  backgroundId: MoonBackgroundId;
  theme: ThemeMode;
  showParticles: boolean;
  /** Stronger lunar prominence on the empty home view, quieter during active reading */
  prominent?: boolean;
}

// Deterministic pseudo-random stars so SSR/hydration and re-renders never flicker
function createStarField(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const seed = (i + 1) * 9301 + 49297;
    const x = (seed % 997) / 9.97;
    const y = ((seed * 7) % 991) / 9.91;
    const size = (i % 5 === 0 ? 2 : i % 3 === 0 ? 1.5 : 1);
    const delay = (i * 0.43) % 8;
    const duration = 6 + (i % 7) * 1.4;
    return { id: i, x, y, size, delay, duration };
  });
}

function createMoonParticles(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const seed = (i + 11) * 4391 + 1237;
    const x = 15 + ((seed % 700) / 10);
    const y = 20 + (((seed * 3) % 650) / 10);
    const size = i % 3 === 0 ? 3 : 2;
    const delay = (i * 0.7) % 10;
    const duration = 7 + (i % 6) * 1.5;
    return { id: i, x, y, size, delay, duration };
  });
}

export function MoonBackdrop({
  backgroundId,
  theme,
  showParticles,
  prominent = false,
}: MoonBackdropProps) {
  const option = getMoonBackgroundOption(backgroundId);
  const stars = useMemo(() => createStarField(42), []);
  const particles = useMemo(() => createMoonParticles(14), []);
  const isDark = theme === 'dark';

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Base ambient radial moonlight glow */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background: isDark
            ? prominent
              ? 'radial-gradient(circle at 50% 24%, rgba(210, 218, 232, 0.14) 0%, rgba(17, 19, 24, 0.42) 38%, rgba(8, 9, 11, 1) 78%)'
              : 'radial-gradient(circle at 50% 10%, rgba(192, 200, 214, 0.08) 0%, rgba(8, 9, 11, 0.96) 62%)'
            : prominent
              ? 'radial-gradient(circle at 50% 22%, rgba(15, 17, 21, 0.07) 0%, rgba(243, 244, 246, 0.85) 50%, rgba(243, 244, 246, 1) 100%)'
              : 'radial-gradient(circle at 50% 0%, rgba(17, 19, 24, 0.04) 0%, rgba(243, 244, 246, 1) 65%)',
        }}
      />

      {/* Full-bleed photographic space scene for crescent / eclipse / horizon */}
      {!option.isOrb && (
        <>
          <img
            src={option.imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            className={`h-full w-full object-cover transition-all duration-700 ${
              isDark
                ? prominent
                  ? 'opacity-65 scale-[1.01]'
                  : 'opacity-28 scale-[1.02]'
                : prominent
                  ? 'opacity-30 grayscale contrast-125 invert'
                  : 'opacity-14 grayscale contrast-125 invert'
            }`}
          />
          <div
            className="absolute inset-0"
            style={{
              background: isDark
                ? prominent
                  ? 'linear-gradient(180deg, rgba(8,9,11,0.38) 0%, rgba(8,9,11,0.58) 55%, rgba(8,9,11,0.92) 100%)'
                  : 'linear-gradient(180deg, rgba(8,9,11,0.68) 0%, rgba(8,9,11,0.84) 60%, rgba(8,9,11,0.95) 100%)'
                : 'linear-gradient(180deg, rgba(243,244,246,0.55) 0%, rgba(243,244,246,0.82) 100%)',
            }}
          />
        </>
      )}

      {/* Drifting starfield (Dark mode) */}
      {isDark && showParticles && (
        <div className="absolute inset-0">
          {stars.map((star) => (
            <span
              key={star.id}
              className="vx-star absolute rounded-full bg-white"
              style={{
                left: `${star.x}%`,
                top: `${star.y}%`,
                width: `${star.size}px`,
                height: `${star.size}px`,
                opacity: prominent ? 0.55 : 0.25,
                animation: `star-drift ${star.duration}s ease-in-out ${star.delay}s infinite`,
              }}
            />
          ))}
        </div>
      )}

      {/* Subtle rotating orbital moon accent behind the workspace when full orb preset is active */}
      {option.isOrb && !prominent && (
        <div
          className={`absolute -right-24 -top-24 h-72 w-72 sm:h-96 sm:w-96 rounded-full transition-opacity duration-700 ${
            isDark ? 'opacity-20' : 'opacity-10'
          }`}
        >
          <img
            src={option.imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            className={`vx-moon-mask animate-lunar-spin h-full w-full rounded-full object-cover ${
              isDark ? 'mix-blend-screen' : 'grayscale mix-blend-multiply'
            }`}
          />
        </div>
      )}

      {/* Ambient moonlight floating dust particles */}
      {isDark && showParticles && prominent && (
        <div className="absolute inset-0">
          {particles.map((p) => (
            <span
              key={p.id}
              className="vx-particle absolute rounded-full bg-silver"
              style={{
                left: `${p.x}%`,
                top: `${p.y}%`,
                width: `${p.size}px`,
                height: `${p.size}px`,
                filter: 'blur(0.6px)',
                animation: `particle-rise ${p.duration}s ease-in-out ${p.delay}s infinite`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface HeroMoonOrbProps {
  backgroundId: MoonBackgroundId;
  theme: ThemeMode;
}

export function HeroMoonOrb({ backgroundId, theme }: HeroMoonOrbProps) {
  const fullMoon = getMoonBackgroundOption('full');
  const isDark = theme === 'dark';

  // When a full-bleed background is selected, render a crisp subtle emblem halo instead of duplicating a big orb
  if (backgroundId !== 'full') {
    return (
      <div className="relative mx-auto flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28">
        <div
          className={`absolute inset-0 rounded-full border ${
            isDark
              ? 'border-white/15 bg-white/[0.04] shadow-[0_0_50px_rgba(205,214,228,0.16)]'
              : 'border-black/12 bg-white/85 shadow-[0_8px_28px_rgba(17,19,24,0.08)]'
          } backdrop-blur-md`}
        />
        <div className="relative h-14 w-14 overflow-hidden rounded-full bg-[#08090B] ring-1 ring-black/15 sm:h-16 sm:w-16">
          <img
            src={fullMoon.imageUrl}
            alt="Bulan perak VexX AI"
            referrerPolicy="no-referrer"
            className="animate-lunar-spin h-full w-full scale-[1.06] object-cover opacity-95"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-moon-float relative mx-auto h-36 w-36 sm:h-44 sm:w-44">
      {/* Outer silver atmospheric halo */}
      <div
        className="absolute -inset-6 rounded-full"
        style={{
          background: isDark
            ? 'radial-gradient(circle, rgba(215, 224, 238, 0.24) 0%, rgba(192, 192, 192, 0.08) 42%, transparent 72%)'
            : 'radial-gradient(circle, rgba(17, 19, 24, 0.12) 0%, transparent 68%)',
        }}
      />
      {/* Rotating orbital hairline ring */}
      <div
        className={`absolute -inset-3 rounded-full border border-dashed ${
          isDark ? 'border-white/15' : 'border-black/12'
        }`}
        style={{ animation: 'lunar-spin 90s linear infinite reverse' }}
      />
      {/* Photorealistic rotating moon sphere */}
      <div className="vx-moon-aura relative h-full w-full overflow-hidden rounded-full bg-obsidian">
        <img
          src={fullMoon.imageUrl}
          alt="Foto bulan realistis bercahaya perak VexX AI"
          referrerPolicy="no-referrer"
          className={`animate-lunar-spin h-full w-full scale-[1.08] rounded-full object-cover ${
            isDark ? 'brightness-105 contrast-105' : 'brightness-95 contrast-110'
          }`}
        />
        {/* Subtle spherical shading overlay */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.12) 0%, rgba(8,9,11,0) 48%, rgba(8,9,11,0.45) 100%)',
          }}
        />
      </div>
    </div>
  );
}
