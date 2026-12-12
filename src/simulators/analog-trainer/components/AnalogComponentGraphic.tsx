import React, { useId } from 'react';
import type { AnalogComponentDef } from '../types/analog';

export interface PinPoint {
  x: number;
  y: number;
}

interface AnalogComponentSvgProps {
  def: AnalogComponentDef;
  points: PinPoint[];
  isGhost?: boolean;
  isSelected?: boolean;
  ledGlow?: number;
  turnsRatio?: { n1: number; n2: number };
}

export const AnalogComponentSvg: React.FC<AnalogComponentSvgProps> = ({
  def,
  points,
  isGhost = false,
  isSelected = false,
  ledGlow = 0,
  turnsRatio,
}) => {
  const uid = useId().replace(/:/g, '');
  if (points.length < 2) return null;
  const p0 = points[0];
  const p1 = points[1];
  const opacity = isGhost ? 0.58 : 1;
  const strokeSel = isSelected ? '#38bdf8' : undefined;

  if (def.kind === 'RESISTOR') {
    const bands = def.bands ?? ['#78350f', '#0f172a', '#dc2626', '#eab308'];
    const cx = (p0.x + p1.x) / 2;
    const cy = (p0.y + p1.y) / 2;
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const angle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    const bodyW = Math.min(34, Math.max(18, dist * 0.72));
    const bodyH = 11.5;
    const resGradId = `res-cyl-${uid}`;

    return (
      <g opacity={opacity} pointerEvents="none">
        <defs>
          <linearGradient id={resGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fdf3dc" />
            <stop offset="30%" stopColor="#f3dfb6" />
            <stop offset="68%" stopColor="#d5b37c" />
            <stop offset="100%" stopColor="#8c6838" />
          </linearGradient>
        </defs>
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#94a3b8"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#f1f5f9"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <circle cx={p0.x} cy={p0.y} r="2.3" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />
        <circle cx={p1.x} cy={p1.y} r="2.3" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />

        <g transform={`translate(${cx}, ${cy}) rotate(${angle})`}>
          <rect
            x={-bodyW / 2}
            y={-bodyH / 2 + 1.8}
            width={bodyW}
            height={bodyH}
            rx={5}
            fill="rgba(15, 23, 42, 0.32)"
          />
          <rect
            x={-bodyW / 2}
            y={-bodyH / 2}
            width={bodyW}
            height={bodyH}
            rx={5}
            fill={`url(#${resGradId})`}
            stroke={strokeSel ?? '#7c5a2c'}
            strokeWidth={isSelected ? '1.8' : '0.9'}
          />
          <rect
            x={-bodyW * 0.32}
            y={-bodyH / 2 + 0.6}
            width="3"
            height={bodyH - 1.2}
            fill={bands[0]}
            opacity="0.92"
          />
          <rect
            x={-bodyW * 0.14}
            y={-bodyH / 2 + 0.6}
            width="3"
            height={bodyH - 1.2}
            fill={bands[1]}
            opacity="0.92"
          />
          <rect
            x={bodyW * 0.05}
            y={-bodyH / 2 + 0.6}
            width="3"
            height={bodyH - 1.2}
            fill={bands[2]}
            opacity="0.92"
          />
          <rect
            x={bodyW * 0.25}
            y={-bodyH / 2 + 0.6}
            width="2.6"
            height={bodyH - 1.2}
            fill={bands[3]}
            opacity="0.92"
          />
          <line
            x1={-bodyW / 2 + 4}
            y1={-bodyH / 2 + 2.2}
            x2={bodyW / 2 - 4}
            y2={-bodyH / 2 + 2.2}
            stroke="rgba(255, 255, 255, 0.55)"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>

        <text
          x={cx}
          y={cy - 9}
          textAnchor="middle"
          fontSize="7"
          fontWeight="800"
          fontFamily="var(--font-mono)"
          fill="#0f172a"
        >
          {def.shortLabel}
        </text>
      </g>
    );
  }

  if (def.kind === 'CAPACITOR') {
    const isElec = def.variant === 'Electrolytic';
    const cx = (p0.x + p1.x) / 2;
    const cy = (p0.y + p1.y) / 2;
    const angle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    const cylGradId = `cap-cyl-${uid}`;
    const topGradId = `cap-top-${uid}`;
    const cerGradId = `cap-cer-${uid}`;

    return (
      <g opacity={opacity} pointerEvents="none">
        <defs>
          <linearGradient id={cylGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1e3a8a" />
            <stop offset="28%" stopColor="#3b82f6" />
            <stop offset="46%" stopColor="#93c5fd" />
            <stop offset="68%" stopColor="#1d4ed8" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <radialGradient id={topGradId} cx="40%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="60%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#64748b" />
          </radialGradient>
          <radialGradient id={cerGradId} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="32%" stopColor="#f59e0b" />
            <stop offset="75%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#78350f" />
          </radialGradient>
        </defs>

        {/* Straight Silver Leads Between Pins (matching resistor) */}
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#94a3b8"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#f1f5f9"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <circle cx={p0.x} cy={p0.y} r="2.3" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />
        <circle cx={p1.x} cy={p1.y} r="2.3" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />

        <g transform={`translate(${cx}, ${cy}) rotate(${angle})`}>
          {isElec ? (
            <>
              {/* Ground Shadow */}
              <rect
                x={-11}
                y={-5.5}
                width="22"
                height="13"
                rx="4"
                fill="rgba(15, 23, 42, 0.3)"
              />
              {/* 3D Cylindrical Sleeve */}
              <rect
                x={-11}
                y={-7}
                width="22"
                height="14"
                rx="3.5"
                fill={`url(#${cylGradId})`}
                stroke={strokeSel ?? '#0f172a'}
                strokeWidth={isSelected ? '1.8' : '0.9'}
              />
              {/* Negative Polarity Stripe */}
              <rect
                x={-11}
                y={2}
                width="22"
                height="3.6"
                rx="1"
                fill="#bfdbfe"
                opacity="0.9"
              />
              {/* Brushed Aluminum End Cap */}
              <ellipse
                cx={9.5}
                cy={0}
                rx="2.6"
                ry="6.2"
                fill={`url(#${topGradId})`}
                stroke="#475569"
                strokeWidth="0.6"
              />
              <line x1={8.5} y1={-3} x2={10.5} y2={3} stroke="#64748b" strokeWidth="0.7" />
              <line x1={10.5} y1={-3} x2={8.5} y2={3} stroke="#64748b" strokeWidth="0.7" />
            </>
          ) : (
            <>
              {/* Ceramic Disc Drop Shadow */}
              <ellipse
                cx={0}
                cy={1.6}
                rx="9.5"
                ry="6.8"
                fill="rgba(15, 23, 42, 0.28)"
              />
              {/* 3D Ceramic Disc Rim Bevel */}
              <ellipse cx={0} cy={0.8} rx="9.5" ry="6.8" fill="#78350f" />
              {/* 3D Glossy Ceramic Disc Body */}
              <ellipse
                cx={0}
                cy={0}
                rx="9.3"
                ry="6.6"
                fill={`url(#${cerGradId})`}
                stroke={strokeSel ?? '#78350f'}
                strokeWidth={isSelected ? '1.8' : '0.9'}
              />
              {/* Specular Glint */}
              <ellipse
                cx={-3}
                cy={-2.5}
                rx="3.4"
                ry="1.4"
                transform="rotate(-18 -3 -2.5)"
                fill="rgba(255, 255, 255, 0.45)"
              />
            </>
          )}
        </g>

        <text
          x={cx}
          y={cy - 10}
          textAnchor="middle"
          fontSize="7"
          fontWeight="800"
          fontFamily="var(--font-mono)"
          fill="#0f172a"
        >
          {def.shortLabel}
        </text>
      </g>
    );
  }

  if (def.kind === 'DIODE') {
    const isZener = def.variant === 'Zener';
    const isSignal = def.variant === 'Signal';
    const bandFill = isZener || isSignal ? '#0f172a' : '#e2e8f0';
    const cx = (p0.x + p1.x) / 2;
    const cy = (p0.y + p1.y) / 2;
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const angle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    const bodyW = Math.min(28, Math.max(16, dist * 0.68));
    const bodyH = 11;
    const dioGradId = `dio-cyl-${uid}`;
    const cTop = isZener ? '#fdba74' : isSignal ? '#fde68a' : '#64748b';
    const cMid = isZener ? '#ea580c' : isSignal ? '#f59e0b' : '#1e293b';
    const cBot = isZener ? '#7c2d12' : isSignal ? '#78350f' : '#020617';

    return (
      <g opacity={opacity} pointerEvents="none">
        <defs>
          <linearGradient id={dioGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={cTop} />
            <stop offset="35%" stopColor={cMid} />
            <stop offset="100%" stopColor={cBot} />
          </linearGradient>
        </defs>
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#94a3b8"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#f1f5f9"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <circle cx={p0.x} cy={p0.y} r="2.3" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />
        <circle cx={p1.x} cy={p1.y} r="2.3" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />

        <g transform={`translate(${cx}, ${cy}) rotate(${angle})`}>
          <rect
            x={-bodyW / 2}
            y={-bodyH / 2 + 1.8}
            width={bodyW}
            height={bodyH}
            rx={3}
            fill="rgba(15, 23, 42, 0.34)"
          />
          <rect
            x={-bodyW / 2}
            y={-bodyH / 2}
            width={bodyW}
            height={bodyH}
            rx={3}
            fill={`url(#${dioGradId})`}
            stroke={strokeSel ?? '#0f172a'}
            strokeWidth={isSelected ? '1.8' : '0.9'}
          />
          <rect
            x={bodyW / 2 - 6.5}
            y={-bodyH / 2 + 0.6}
            width="3.8"
            height={bodyH - 1.2}
            fill={bandFill}
            opacity="0.92"
          />
          <line
            x1={-bodyW / 2 + 3}
            y1={-bodyH / 2 + 2.2}
            x2={bodyW / 2 - 3}
            y2={-bodyH / 2 + 2.2}
            stroke="rgba(255, 255, 255, 0.45)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>

        <text
          x={cx}
          y={cy - 9}
          textAnchor="middle"
          fontSize="7"
          fontWeight="800"
          fontFamily="var(--font-mono)"
          fill="#0f172a"
        >
          {def.shortLabel}
        </text>
      </g>
    );
  }

  if (def.kind === 'BATTERY') {
    const cx = (p0.x + p1.x) / 2;
    const cy = (p0.y + p1.y) / 2;
    const angle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    const batGradId = `bat-body-${uid}`;
    const copGradId = `bat-cop-${uid}`;

    return (
      <g opacity={opacity} pointerEvents="none">
        <defs>
          <linearGradient id={batGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3f3f46" />
            <stop offset="40%" stopColor="#18181b" />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>
          <linearGradient id={copGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fcd34d" />
            <stop offset="45%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#78350f" />
          </linearGradient>
        </defs>

        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#94a3b8"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#f1f5f9"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <circle cx={p0.x} cy={p0.y} r="2.3" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.8" />
        <circle cx={p1.x} cy={p1.y} r="2.3" fill="#1e293b" stroke="#0f172a" strokeWidth="0.8" />

        <g transform={`translate(${cx}, ${cy}) rotate(${angle})`}>
          <rect
            x={-15}
            y={-6.5}
            width="30"
            height="15"
            rx="3"
            fill="rgba(15, 23, 42, 0.34)"
          />
          {/* Negative Charcoal Body */}
          <rect
            x={-15}
            y={-8}
            width="30"
            height="16"
            rx="2.8"
            fill={`url(#${batGradId})`}
            stroke={strokeSel ?? '#09090b'}
            strokeWidth={isSelected ? '1.8' : '1'}
          />
          {/* Positive Copper Top Half (Pin 0 side = -15) */}
          <rect
            x={-15}
            y={-8}
            width="10"
            height="16"
            rx="2.5"
            fill={`url(#${copGradId})`}
          />
          <rect x={-17} y={-3.5} width="2.5" height="7" rx="1" fill="#e2e8f0" />
          <text x={-10} y={2.5} textAnchor="middle" fontSize="8" fontWeight="900" fill="#18181b">
            +
          </text>
          <text x={9} y={2.5} textAnchor="middle" fontSize="8" fontWeight="900" fill="#e4e4e7">
            −
          </text>
        </g>

        <text
          x={cx}
          y={cy - 11}
          textAnchor="middle"
          fontSize="7"
          fontWeight="800"
          fontFamily="var(--font-mono)"
          fill="#0f172a"
        >
          {def.shortLabel}
        </text>
      </g>
    );
  }

  if (def.kind === 'LED') {
    const cx = (p0.x + p1.x) / 2;
    const cy = (p0.y + p1.y) / 2;
    const angle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    const baseColor = def.ledColor ?? '#ef4444';
    const domeGradId = `led-dome-${uid}`;
    const glowGradId = `led-glow-${uid}`;
    const isLit = ledGlow > 0.02;

    return (
      <g opacity={opacity} pointerEvents="none">
        <defs>
          <radialGradient id={domeGradId} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={isLit ? 0.95 : 0.45} />
            <stop offset="35%" stopColor={baseColor} />
            <stop offset="100%" stopColor="#0f172a" stopOpacity={isLit ? 0.35 : 0.72} />
          </radialGradient>
          <radialGradient id={glowGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={baseColor} stopOpacity={0.75 * ledGlow} />
            <stop offset="55%" stopColor={baseColor} stopOpacity={0.28 * ledGlow} />
            <stop offset="100%" stopColor={baseColor} stopOpacity="0" />
          </radialGradient>
        </defs>

        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#94a3b8"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke="#f1f5f9"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <circle cx={p0.x} cy={p0.y} r="2.3" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />
        <circle cx={p1.x} cy={p1.y} r="2.3" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />

        {isLit && (
          <circle
            cx={cx}
            cy={cy}
            r={16 + ledGlow * 8}
            fill={`url(#${glowGradId})`}
          />
        )}

        <g transform={`translate(${cx}, ${cy}) rotate(${angle})`}>
          {/* Base Flange with Flat Cathode Side on Right */}
          <circle
            cx={0}
            cy={0}
            r="8.2"
            fill={baseColor}
            opacity="0.35"
            stroke={strokeSel ?? '#1e293b'}
            strokeWidth={isSelected ? '1.8' : '0.9'}
          />
          <rect x={5.5} y={-5.5} width="2.8" height="11" fill="#0f172a" opacity="0.55" />
          {/* 3D Glossy LED Dome */}
          <circle
            cx={0}
            cy={0}
            r="6.6"
            fill={`url(#${domeGradId})`}
            stroke={baseColor}
            strokeWidth="0.8"
          />
          <ellipse
            cx={-2.2}
            cy={-2.2}
            rx="2.3"
            ry="1.2"
            transform="rotate(-30 -2.2 -2.2)"
            fill="rgba(255, 255, 255, 0.72)"
          />
        </g>

        <text
          x={cx}
          y={cy - 11}
          textAnchor="middle"
          fontSize="6.8"
          fontWeight="800"
          fontFamily="var(--font-mono)"
          fill="#0f172a"
        >
          {def.shortLabel}
        </text>
      </g>
    );
  }

  if (def.kind === 'TRANSFORMER' && points.length >= 4) {
    const p2 = points[2];
    const p3 = points[3];
    const cx = (p0.x + p1.x + p2.x + p3.x) / 4;
    const cy = (p0.y + p1.y + p2.y + p3.y) / 4;
    const pMidX = (p0.x + p1.x) / 2;
    const pMidY = (p0.y + p1.y) / 2;
    const sMidX = (p2.x + p3.x) / 2;
    const sMidY = (p2.y + p3.y) / 2;
    const angle = (Math.atan2(sMidY - pMidY, sMidX - pMidX) * 180) / Math.PI;
    const n1 = turnsRatio?.n1 ?? 100;
    const n2 = turnsRatio?.n2 ?? 100;
    const coreGradId = `xfmr-core-${uid}`;
    const coilGradId = `xfmr-coil-${uid}`;
    const pinLabels = ['P+', 'P−', 'S+', 'S−'];
    const targets = [
      { x: cx - 10, y: cy - 3 },
      { x: cx - 10, y: cy + 3 },
      { x: cx + 10, y: cy - 3 },
      { x: cx + 10, y: cy + 3 },
    ];

    return (
      <g opacity={opacity} pointerEvents="none">
        <defs>
          <linearGradient id={coreGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#64748b" />
            <stop offset="45%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <linearGradient id={coilGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="50%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#78350f" />
          </linearGradient>
        </defs>

        {points.slice(0, 4).map((pt, idx) => (
          <React.Fragment key={idx}>
            <line
              x1={pt.x}
              y1={pt.y}
              x2={targets[idx].x}
              y2={targets[idx].y}
              stroke="#94a3b8"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <line
              x1={pt.x}
              y1={pt.y}
              x2={targets[idx].x}
              y2={targets[idx].y}
              stroke="#f1f5f9"
              strokeWidth="0.9"
              strokeLinecap="round"
            />
            <circle
              cx={pt.x}
              cy={pt.y}
              r="2.2"
              fill={idx % 2 === 0 ? '#fca5a5' : '#cbd5e1'}
              stroke="#334155"
              strokeWidth="0.8"
            />
            <text
              x={pt.x}
              y={pt.y + 8.5}
              textAnchor="middle"
              fontSize="5.4"
              fontWeight="800"
              fontFamily="var(--font-mono)"
              fill="#0f172a"
            >
              {pinLabels[idx]}
            </text>
          </React.Fragment>
        ))}

        <g transform={`translate(${cx}, ${cy}) rotate(${angle})`}>
          <rect x={-14} y={-9.5} width="28" height="21" rx="3" fill="rgba(15, 23, 42, 0.35)" />
          <rect
            x={-14}
            y={-11}
            width="28"
            height="21"
            rx="3"
            fill={`url(#${coreGradId})`}
            stroke={strokeSel ?? '#0f172a'}
            strokeWidth={isSelected ? '1.8' : '1'}
          />
          {/* Primary & Secondary Copper Coils */}
          <rect x={-11} y={-8} width="7" height="15" rx="1.5" fill={`url(#${coilGradId})`} />
          <rect x={4} y={-8} width="7" height="15" rx="1.5" fill={`url(#${coilGradId})`} />
          {/* Laminated Core Lines */}
          <line x1={-1.2} y1={-8.5} x2={-1.2} y2={7.5} stroke="#e2e8f0" strokeWidth="1.2" />
          <line x1={1.2} y1={-8.5} x2={1.2} y2={7.5} stroke="#e2e8f0" strokeWidth="1.2" />
          {/* Polarity Dots */}
          <circle cx={-7.5} cy={-5.5} r="1.3" fill="#fef08a" />
          <circle cx={7.5} cy={-5.5} r="1.3" fill="#fef08a" />
        </g>

        <text
          x={cx}
          y={cy - 13}
          textAnchor="middle"
          fontSize="6.8"
          fontWeight="800"
          fontFamily="var(--font-mono)"
          fill="#0f172a"
        >
          {`${n1}:${n2}`}
        </text>
      </g>
    );
  }

  // TRANSISTOR (TO-92 3-pin Semi-3D Dome)
  const p2 = points[2] ?? p1;
  const cx = (p0.x + p1.x + p2.x) / 3;
  const bodyY = Math.max(20, Math.min(p0.y, p1.y, p2.y) - 9);
  const legTargets = [cx - 5.5, cx, cx + 5.5];
  const bjtGradId = `bjt-dome-${uid}`;

  return (
    <g opacity={opacity} pointerEvents="none">
      <defs>
        <radialGradient id={bjtGradId} cx="40%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#64748b" />
          <stop offset="45%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#020617" />
        </radialGradient>
      </defs>
      {[p0, p1, p2].map((pt, idx) => (
        <React.Fragment key={idx}>
          <line
            x1={pt.x}
            y1={pt.y}
            x2={legTargets[idx]}
            y2={bodyY}
            stroke="#94a3b8"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <line
            x1={pt.x}
            y1={pt.y}
            x2={legTargets[idx]}
            y2={bodyY}
            stroke="#f1f5f9"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <circle cx={pt.x} cy={pt.y} r="2.2" fill="#e2e8f0" stroke="#334155" strokeWidth="0.8" />
          <text
            x={pt.x}
            y={pt.y - 4.5}
            textAnchor="middle"
            fontSize="5.8"
            fontWeight="800"
            fontFamily="var(--font-mono)"
            fill="#0f172a"
          >
            {idx === 0 ? 'E' : idx === 1 ? 'B' : 'C'}
          </text>
        </React.Fragment>
      ))}
      <path
        d={`M ${cx - 11} ${bodyY + 2} L ${cx + 11} ${bodyY + 2} A 11 10.5 0 0 0 ${cx - 11} ${bodyY + 2} Z`}
        fill="rgba(15, 23, 42, 0.35)"
      />
      <path
        d={`M ${cx - 11} ${bodyY} L ${cx + 11} ${bodyY} A 11 10.5 0 0 0 ${cx - 11} ${bodyY} Z`}
        fill={`url(#${bjtGradId})`}
        stroke={strokeSel ?? '#020617'}
        strokeWidth={isSelected ? '1.8' : '0.9'}
      />
      <rect x={cx - 9.5} y={bodyY - 2.2} width="19" height="2.2" fill="#475569" rx="1" />
      <text
        x={cx}
        y={bodyY - 12}
        textAnchor="middle"
        fontSize="7"
        fontWeight="800"
        fontFamily="var(--font-mono)"
        fill="#0f172a"
      >
        {def.shortLabel}
      </text>
    </g>
  );
};

export const AnalogComponentDragPreview: React.FC<{ def: AnalogComponentDef }> = ({
  def,
}) => {
  const pts =
    def.pinCount === 4
      ? [
          { x: 12, y: 26 },
          { x: 24, y: 26 },
          { x: 62, y: 26 },
          { x: 74, y: 26 },
        ]
      : def.pinCount === 3
      ? [
          { x: 18, y: 30 },
          { x: 43, y: 30 },
          { x: 68, y: 30 },
        ]
      : [
          { x: 12, y: 28 },
          { x: 74, y: 28 },
        ];
  return (
    <div className="analog-drag-preview">
      <svg width="86" height="44" viewBox="0 0 86 44">
        <AnalogComponentSvg def={def} points={pts} />
      </svg>
    </div>
  );
};
