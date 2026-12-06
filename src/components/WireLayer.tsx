import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatNodeLabel, normalizeNodeId } from '../engine/simulator';
import type { JumperWire } from '../types/trainer';

interface Point {
  x: number;
  y: number;
}

interface WireLayerProps {
  benchRef: React.RefObject<HTMLDivElement | null>;
  wires: JumperWire[];
  wireStart: string | null;
  isWiringMode: boolean;
  activeColor: string;
  onDeleteWire: (id: string) => void;
  onPickupWireEnd: (wire: JumperWire, end: 'from' | 'to', e: React.PointerEvent) => void;
}

function buildWirePath(p1: Point, p2: Point, index = 0): string {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;

  const spread = ((index % 5) - 2) * 8;

  if (Math.abs(dy) > 48) {
    const top = p1.y < p2.y ? p1 : p2;
    const bot = p1.y < p2.y ? p2 : p1;
    const spanY = bot.y - top.y;
    const sag = Math.min(48, spanY * 0.35);
    const c1x = top.x + (bot.x - top.x) * 0.15 + spread;
    const c1y = top.y + sag;
    const c2x = bot.x - (bot.x - top.x) * 0.15 + spread;
    const c2y = bot.y - sag * 0.6;
    return `M ${top.x} ${top.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${bot.x} ${bot.y}`;
  }

  const lift = Math.min(34, 10 + dist * 0.1) + (index % 3) * 4;
  const midX = (p1.x + p2.x) / 2 + spread * 0.5;
  const midY = Math.min(p1.y, p2.y) - lift;
  return `M ${p1.x} ${p1.y} Q ${midX} ${midY} ${p2.x} ${p2.y}`;
}

export const WireLayer: React.FC<WireLayerProps> = React.memo(({
  benchRef,
  wires,
  wireStart,
  isWiringMode,
  activeColor,
  onDeleteWire,
  onPickupWireEnd,
}) => {
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 1200, h: 700 });
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);

  const previewShadowRef = useRef<SVGPathElement | null>(null);
  const previewLineRef = useRef<SVGPathElement | null>(null);
  const lastPointerRef = useRef<Point | null>(null);

  const measureAllNodes = useCallback(() => {
    const bench = benchRef.current;
    if (!bench) return;
    const benchRect = bench.getBoundingClientRect();
    if (benchRect.width === 0 || benchRect.height === 0) return;

    const innerW = bench.clientWidth || benchRect.width;
    const innerH = bench.clientHeight || benchRect.height;
    const originX = benchRect.left + bench.clientLeft;
    const originY = benchRect.top + bench.clientTop;
    setSize({ w: innerW, h: innerH });

    const next: Record<string, Point> = {};
    const els = bench.querySelectorAll<HTMLElement | SVGElement>('[data-node-id]');
    els.forEach((el) => {
      const id = el.getAttribute('data-node-id');
      if (id) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          next[id] = {
            x: r.left - originX + r.width / 2,
            y: r.top - originY + r.height / 2,
          };
        }
      }
    });
    setPositions(next);
  }, [benchRef]);

  useLayoutEffect(() => {
    measureAllNodes();
    const raf = window.requestAnimationFrame(() => measureAllNodes());
    const t1 = window.setTimeout(() => measureAllNodes(), 80);

    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) measureAllNodes();
    });

    const bench = benchRef.current;
    if (!bench) {
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(raf);
        window.clearTimeout(t1);
      };
    }

    const ro = new ResizeObserver(() => measureAllNodes());
    ro.observe(bench);
    window.addEventListener('resize', measureAllNodes);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      ro.disconnect();
      window.removeEventListener('resize', measureAllNodes);
    };
  }, [benchRef, measureAllNodes]);

  const startPt = wireStart ? positions[normalizeNodeId(wireStart)] : null;

  // Direct DOM update for live wire preview — zero React re-renders on mousemove
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const bench = benchRef.current;
      if (!bench) return;
      const rect = bench.getBoundingClientRect();
      const pt = {
        x: e.clientX - (rect.left + bench.clientLeft),
        y: e.clientY - (rect.top + bench.clientTop),
      };
      lastPointerRef.current = pt;
      if (wireStart && startPt) {
        const d = buildWirePath(startPt, pt, 0);
        previewShadowRef.current?.setAttribute('d', d);
        previewLineRef.current?.setAttribute('d', d);
      }
    };

    if (wireStart && startPt && lastPointerRef.current) {
      const d = buildWirePath(startPt, lastPointerRef.current, 0);
      previewShadowRef.current?.setAttribute('d', d);
      previewLineRef.current?.setAttribute('d', d);
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [benchRef, wireStart, startPt]);

  return (
    <svg
      className={`wire-overlay-svg ${isWiringMode ? 'wiring-translucent' : ''}`}
      width={size.w}
      height={size.h}
      viewBox={`0 0 ${size.w} ${size.h}`}
    >
      {wires.map((w, idx) => {
        const p1 = positions[normalizeNodeId(w.from)];
        const p2 = positions[normalizeNodeId(w.to)];
        if (!p1 || !p2) return null;
        const d = buildWirePath(p1, p2, idx);
        const isHovered = !isWiringMode && hoveredWireId === w.id;
        const isDimmed = !isWiringMode && hoveredWireId !== null && !isHovered;

        return (
          <g
            key={w.id}
            className="wire-group"
            opacity={isDimmed ? 0.35 : undefined}
            onMouseEnter={() => {
              if (!isWiringMode) setHoveredWireId(w.id);
            }}
            onMouseLeave={() => setHoveredWireId(null)}
            onClick={(e) => {
              if (isWiringMode) return;
              e.stopPropagation();
              onDeleteWire(w.id);
            }}
            onContextMenu={(e) => {
              if (isWiringMode) return;
              e.preventDefault();
              e.stopPropagation();
              onDeleteWire(w.id);
            }}
          >
            <title>{`${formatNodeLabel(w.from)} ↔ ${formatNodeLabel(w.to)} (Drag endpoint to move, click wire to remove)`}</title>
            <path
              d={d}
              fill="none"
              stroke="rgba(0, 0, 0, 0.38)"
              strokeWidth={isHovered ? 6.5 : 4.8}
              strokeLinecap="round"
              transform="translate(0, 2.5)"
            />
            <path
              d={d}
              fill="none"
              stroke="rgba(15, 23, 42, 0.78)"
              strokeWidth={isHovered ? 5.2 : 3.8}
              strokeLinecap="round"
            />
            <path
              d={d}
              fill="none"
              stroke={isHovered ? '#f87171' : w.color}
              strokeWidth={isHovered ? 3.8 : 2.6}
              strokeLinecap="round"
            />
            <path
              d={d}
              fill="none"
              stroke="rgba(255, 255, 255, 0.32)"
              strokeWidth={0.9}
              strokeLinecap="round"
            />
            <path
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth={14}
              className="wire-hit-path"
            />
            <circle cx={p1.x} cy={p1.y} r={4.2} fill="#1e293b" stroke={w.color} strokeWidth={1.3} pointerEvents="none" />
            <circle cx={p1.x} cy={p1.y} r={1.8} fill="#fde047" pointerEvents="none" />
            <circle cx={p2.x} cy={p2.y} r={4.2} fill="#1e293b" stroke={w.color} strokeWidth={1.3} pointerEvents="none" />
            <circle cx={p2.x} cy={p2.y} r={1.8} fill="#fde047" pointerEvents="none" />

            {isHovered && (
              <>
                <circle
                  cx={p1.x}
                  cy={p1.y}
                  r={7}
                  fill="rgba(250, 204, 21, 0.35)"
                  stroke="#facc15"
                  strokeWidth={1.5}
                  style={{ cursor: 'grab', pointerEvents: 'all' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onPickupWireEnd(w, 'from', e);
                  }}
                />
                <circle
                  cx={p2.x}
                  cy={p2.y}
                  r={7}
                  fill="rgba(250, 204, 21, 0.35)"
                  stroke="#facc15"
                  strokeWidth={1.5}
                  style={{ cursor: 'grab', pointerEvents: 'all' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onPickupWireEnd(w, 'to', e);
                  }}
                />
              </>
            )}
          </g>
        );
      })}

      {startPt && (
        <g pointerEvents="none" opacity={0.92}>
          <path
            ref={previewShadowRef}
            d={`M ${startPt.x} ${startPt.y} L ${startPt.x} ${startPt.y}`}
            fill="none"
            stroke="rgba(0,0,0,0.35)"
            strokeWidth={4.5}
            strokeLinecap="round"
            transform="translate(0, 2)"
          />
          <path
            ref={previewLineRef}
            d={`M ${startPt.x} ${startPt.y} L ${startPt.x} ${startPt.y}`}
            fill="none"
            stroke={activeColor}
            strokeWidth={2.8}
            strokeDasharray="6 4"
            strokeLinecap="round"
          />
          <circle cx={startPt.x} cy={startPt.y} r={4.5} fill="#facc15" stroke="#0f172a" strokeWidth={1} />
        </g>
      )}
    </svg>
  );
});
