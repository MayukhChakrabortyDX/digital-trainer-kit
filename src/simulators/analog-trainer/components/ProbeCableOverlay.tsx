import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

interface Point {
  x: number;
  y: number;
}

export interface ProbeCableSpec {
  id: string;
  plugId: string;
  targetHole: string | null;
  color: string;
}

interface ProbeCableOverlayProps {
  cables: ProbeCableSpec[];
  wireStart: string | null;
  isWiringMode: boolean;
}

function buildProbeCablePath(plug: Point, tip: Point): string {
  const dx = tip.x - plug.x;
  const dy = tip.y - plug.y;
  const sag = Math.max(36, Math.abs(dy) * 0.28 + 26);
  const c1x = plug.x - Math.sign(dx || 1) * Math.max(32, Math.abs(dx) * 0.18);
  const c1y = plug.y + sag;
  const c2x = tip.x + 28;
  const c2y = tip.y - Math.max(32, sag * 0.45);
  return `M ${plug.x} ${plug.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tip.x} ${tip.y}`;
}

export const ProbeCableOverlay: React.FC<ProbeCableOverlayProps> = ({
  cables,
  wireStart,
  isWiringMode,
}) => {
  const [measured, setMeasured] = useState<{
    lines: { key: string; plug: Point; target: Point; color: string }[];
    previewPlug: Point | null;
  }>({
    lines: [],
    previewPlug: null,
  });

  const previewRef = useRef<SVGPathElement | null>(null);
  const previewShadowRef = useRef<SVGPathElement | null>(null);

  const hasAnyProbe = Boolean(
    cables.some((c) => Boolean(c.targetHole)) ||
      (wireStart && cables.some((c) => c.plugId === wireStart))
  );

  const measure = useCallback(() => {
    const getPlugCenter = (plugId: string): Point | null => {
      const el = document.querySelector<HTMLElement>(`[data-probe-plug="${plugId}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };

    const getHoleCenter = (nodeId: string | null): Point | null => {
      if (!nodeId) return null;
      const el = document.querySelector<SVGElement | HTMLElement>(
        `[data-node-id="${nodeId}"]`
      );
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return {
        x: r.left + r.width / 2 + 16,
        y: r.top + r.height / 2 - 36,
      };
    };

    const lines: { key: string; plug: Point; target: Point; color: string }[] = [];
    for (const c of cables) {
      if (!c.targetHole) continue;
      const plug = getPlugCenter(c.plugId);
      const target = getHoleCenter(c.targetHole);
      if (plug && target) {
        lines.push({ key: c.id, plug, target, color: c.color });
      }
    }

    const previewPlug = wireStart ? getPlugCenter(wireStart) : null;
    setMeasured({ lines, previewPlug });
  }, [cables, wireStart]);

  useLayoutEffect(() => {
    if (!hasAnyProbe) return;
    const raf = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [hasAnyProbe, measure]);

  const previewColor =
    cables.find((c) => c.plugId === wireStart)?.color ?? '#1f2937';

  useEffect(() => {
    const plug = measured.previewPlug;
    if (!plug) return;

    const onMove = (e: PointerEvent) => {
      const d = buildProbeCablePath(plug, { x: e.clientX, y: e.clientY });
      previewShadowRef.current?.setAttribute('d', d);
      previewRef.current?.setAttribute('d', d);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [measured.previewPlug]);

  if (!hasAnyProbe) return null;

  return (
    <svg className="probe-cable-overlay" aria-hidden="true">
      <g
        opacity={isWiringMode ? 0.22 : 1}
        style={{ transition: 'opacity 0.12s ease' }}
      >
        {measured.lines.map((c) => {
          const d = buildProbeCablePath(c.plug, c.target);
          return (
            <g key={c.key}>
              <path
                d={d}
                fill="none"
                stroke="rgba(2, 6, 23, 0.45)"
                strokeWidth="5.5"
                strokeLinecap="round"
                transform="translate(0, 2)"
              />
              <path
                d={d}
                fill="none"
                stroke={c.color}
                strokeWidth="3.6"
                strokeLinecap="round"
              />
              <path
                d={d}
                fill="none"
                stroke="rgba(255, 255, 255, 0.25)"
                strokeWidth="1"
                strokeLinecap="round"
              />
            </g>
          );
        })}
      </g>

      {measured.previewPlug && (
        <g>
          <path
            ref={previewShadowRef}
            d={`M ${measured.previewPlug.x} ${measured.previewPlug.y} L ${measured.previewPlug.x} ${measured.previewPlug.y}`}
            fill="none"
            stroke="rgba(0, 0, 0, 0.35)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            ref={previewRef}
            d={`M ${measured.previewPlug.x} ${measured.previewPlug.y} L ${measured.previewPlug.x} ${measured.previewPlug.y}`}
            fill="none"
            stroke={previewColor}
            strokeWidth="3.2"
            strokeDasharray="6 4"
            strokeLinecap="round"
          />
        </g>
      )}
    </svg>
  );
};
