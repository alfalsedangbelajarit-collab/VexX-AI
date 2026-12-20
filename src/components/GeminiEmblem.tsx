import { useId } from 'react';

interface GeminiEmblemProps {
  size?: number;
  className?: string;
  glow?: boolean;
}

/**
 * Original Gemini-style four-point metallic silver orbital emblem for VexX AI.
 */
export function GeminiEmblem({ size = 40, className = '', glow = true }: GeminiEmblemProps) {
  const uid = useId().replace(/:/g, '');
  const starGrad = `vx-star-${uid}`;
  const ringGrad = `vx-ring-${uid}`;
  const haloGrad = `vx-halo-${uid}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {glow && (
        <span
          className="pointer-events-none absolute -inset-3 rounded-full opacity-75"
          style={{
            background:
              'radial-gradient(circle, rgba(226, 232, 240, 0.24) 0%, rgba(192, 192, 192, 0.06) 52%, transparent 74%)',
          }}
        />
      )}
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className="relative z-10"
      >
        <circle cx="32" cy="32" r="27" fill={`url(#${haloGrad})`} />
        <circle
          cx="32"
          cy="32"
          r="24"
          stroke={`url(#${ringGrad})`}
          strokeWidth="1.25"
          strokeOpacity="0.6"
        />
        <ellipse
          cx="32"
          cy="32"
          rx="22"
          ry="9"
          transform="rotate(-28 32 32)"
          stroke={`url(#${ringGrad})`}
          strokeWidth="1"
          strokeOpacity="0.38"
        />
        <path
          d="M32 10C33.8 23.2 40.8 30.2 54 32C40.8 33.8 33.8 40.8 32 54C30.2 40.8 23.2 33.8 10 32C23.2 30.2 30.2 23.2 32 10Z"
          fill={`url(#${starGrad})`}
        />
        <path
          d="M32 18C33 26.2 37.8 31 46 32C37.8 33 33 37.8 32 46C31 37.8 26.2 33 18 32C26.2 31 31 26.2 32 18Z"
          fill="#FFFFFF"
          fillOpacity="0.55"
        />
        <defs>
          <radialGradient id={haloGrad} cx="0.5" cy="0.5" r="0.5">
            <stop stopColor="#E5E7EB" stopOpacity="0.18" />
            <stop offset="1" stopColor="#08090B" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={starGrad} x1="14" y1="12" x2="50" y2="52" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="0.48" stopColor="#D4D9E2" />
            <stop offset="1" stopColor="#7C8494" />
          </linearGradient>
          <linearGradient id={ringGrad} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="0.55" stopColor="#B8C0CC" />
            <stop offset="1" stopColor="#4B5260" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}
