import React, { useId } from 'react';

export type LedColorState = 'red' | 'green' | 'amber' | 'off';

interface Led3DProps {
  state: LedColorState;
  size?: number;
  title?: string;
}

const PALETTES: Record<
  LedColorState,
  { core: string; mid: string; edge: string; rim: string; glow: string }
> = {
  red: {
    core: '#ffffff',
    mid: '#ff3b3b',
    edge: '#b91c1c',
    rim: '#450a0a',
    glow: 'rgba(239, 68, 68, 0.75)',
  },
  green: {
    core: '#ffffff',
    mid: '#22c55e',
    edge: '#15803d',
    rim: '#052e16',
    glow: 'rgba(34, 197, 94, 0.75)',
  },
  amber: {
    core: '#fff7ed',
    mid: '#f97316',
    edge: '#c2410c',
    rim: '#431407',
    glow: 'rgba(249, 115, 22, 0.75)',
  },
  off: {
    core: '#e2e8f0',
    mid: '#94a3b8',
    edge: '#475569',
    rim: '#1e293b',
    glow: 'transparent',
  },
};

export const Led3D: React.FC<Led3DProps> = ({ state, size = 26, title }) => {
  const uid = useId().replace(/:/g, '');
  const p = PALETTES[state];
  const isLit = state !== 'off';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      style={{
        display: 'block',
        flexShrink: 0,
        overflow: 'visible',
      }}
    >
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={`bezel-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="45%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <radialGradient id={`dome-${uid}`} cx="35%" cy="30%" r="68%">
          <stop offset="0%" stopColor={p.core} />
          <stop offset="28%" stopColor={p.mid} />
          <stop offset="76%" stopColor={p.edge} />
          <stop offset="100%" stopColor={p.rim} />
        </radialGradient>
        {isLit && (
          <radialGradient id={`glow-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={p.mid} stopOpacity="0.85" />
            <stop offset="45%" stopColor={p.mid} stopOpacity="0.38" />
            <stop offset="100%" stopColor={p.mid} stopOpacity="0" />
          </radialGradient>
        )}
      </defs>

      {/* Lightweight vector outer glow halo when lit */}
      {isLit && (
        <circle
          cx="16"
          cy="16"
          r="25"
          fill={`url(#glow-${uid})`}
          pointerEvents="none"
        />
      )}

      {/* Outer metallic mounting collar */}
      <circle
        cx="16"
        cy="16"
        r="15"
        fill={`url(#bezel-${uid})`}
        stroke="#1e293b"
        strokeWidth="1"
      />
      {/* Inner recessed seat */}
      <circle cx="16" cy="16" r="12" fill="#0f172a" />

      {/* 3D Epoxy Dome */}
      <circle cx="16" cy="16" r="10.8" fill={`url(#dome-${uid})`} />

      {/* Subtle internal LED die/cup silhouette */}
      <rect
        x="13.5"
        y="14"
        width="5"
        height="4"
        rx="1"
        fill="rgba(0,0,0,0.18)"
        pointerEvents="none"
      />

      {/* Glossy curved top-left specular crescent */}
      <path
        d="M 9.2 13.5 A 7.5 7.5 0 0 1 18.2 7.6"
        fill="none"
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="1.9"
        strokeLinecap="round"
        pointerEvents="none"
      />
      {/* Crisp specular pinpoint */}
      <circle cx="11.5" cy="11" r="1.4" fill="rgba(255,255,255,0.9)" />
    </svg>
  );
};
