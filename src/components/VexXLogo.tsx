import { useId } from 'react';

interface VexXLogoProps {
  size?: number;
  className?: string;
}

export function VexXLogo({ size = 32, className = '' }: VexXLogoProps) {
  const uid = useId().replace(/:/g, '');
  const ringId = `vx-ring-${uid}`;
  const vId = `vx-v-${uid}`;
  const glowId = `vx-glow-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="28" fill={`url(#${glowId})`} />
      <circle
        cx="32"
        cy="32"
        r="24"
        stroke={`url(#${ringId})`}
        strokeWidth="1.5"
        strokeOpacity="0.65"
      />
      <path
        d="M41.5 14.5a19.5 19.5 0 1 0 0 35 15.8 15.8 0 1 1 0-35Z"
        fill={`url(#${ringId})`}
        fillOpacity="0.22"
      />
      <path
        d="M19 22L32 45L45 22"
        stroke={`url(#${vId})`}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M25.5 22L32 33.5L38.5 22"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.82"
      />
      <defs>
        <radialGradient id={glowId} cx="0.5" cy="0.35" r="0.65">
          <stop stopColor="#E5E7EB" stopOpacity="0.22" />
          <stop offset="1" stopColor="#08090B" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={ringId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="0.5" stopColor="#B8C0CC" />
          <stop offset="1" stopColor="#525866" />
        </linearGradient>
        <linearGradient id={vId} x1="19" y1="20" x2="45" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="0.52" stopColor="#C4CAD4" />
          <stop offset="1" stopColor="#7A8291" />
        </linearGradient>
      </defs>
    </svg>
  );
}
