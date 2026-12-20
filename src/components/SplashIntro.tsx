import { useEffect, useState } from 'react';
import { VexXLogo } from './VexXLogo';

interface SplashIntroProps {
  onFinish: () => void;
}

export function SplashIntro({ onFinish }: SplashIntroProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 1050);
    const doneTimer = window.setTimeout(() => onFinish(), 1500);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <div
      role="status"
      aria-label="Memuat VexX AI"
      onClick={onFinish}
      className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[#08090B] transition-opacity duration-500 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div
        className="pointer-events-none absolute h-72 w-72 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(220,226,236,0.18) 0%, rgba(192,192,192,0.04) 45%, transparent 72%)',
        }}
      />
      <div className="animate-splash-rise relative flex flex-col items-center gap-5">
        <div className="relative flex h-24 w-24 items-center justify-center rounded-full border border-white/15 bg-white/[0.03] shadow-[0_0_60px_rgba(200,208,220,0.16)]">
          <img
            src="/src/assets/images/moon_silver_full_1797681505678.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="animate-lunar-spin absolute inset-0 h-full w-full rounded-full object-cover opacity-22 mix-blend-screen"
          />
          <VexXLogo size={54} className="relative z-10 text-white" />
        </div>
        <div className="text-center">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white">
            VexX <span className="vx-silver-text">AI</span>
          </h1>
          <p className="mt-1.5 text-sm text-[#9DA5B4]">Lunar Intelligence</p>
        </div>
        <div className="mt-2 h-[2px] w-28 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-full origin-left bg-gradient-to-r from-[#8E96A4] via-white to-[#C0C0C0] transition-transform duration-1000 ease-out" />
        </div>
      </div>
    </div>
  );
}
