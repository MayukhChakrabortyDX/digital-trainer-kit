import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

interface Point {
  x: number;
  y: number;
}

interface ProbeCableOverlayProps {
  dmmOpen: boolean;
  redProbe: string | null;
  comProbe: string | null;
  fgOpen: boolean;
  fgOutProbe: string | null;
  fgGndProbe: string | null;
  oscOpen: boolean;
  oscCh1Probe: string | null;
  oscCh2Probe: string | null;
  oscGndProbe: string | null;
  psuOpen: boolean;
  psuCh1PosProbe: string | null;
  psuCh1NegProbe: string | null;
  psuCh2PosProbe: string | null;
  psuCh2NegProbe: string | null;
  wireStart: string | null;
  moveTick: number;
}

function buildProbeCablePath(plug: Point, tip: Point): string {
  const dx = tip.x - plug.x;
  const dy = tip.y - plug.y;
  const sag = Math.max(46, Math.abs(dy) * 0.35 + 36);
  const c1x = plug.x + dx * 0.12;
  const c1y = plug.y + sag;
  const c2x = tip.x + 28;
  const c2y = tip.y - Math.max(36, sag * 0.5);
  return `M ${plug.x} ${plug.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tip.x} ${tip.y}`;
}

export const ProbeCableOverlay: React.FC<ProbeCableOverlayProps> = ({
  dmmOpen,
  redProbe,
  comProbe,
  fgOpen,
  fgOutProbe,
  fgGndProbe,
  oscOpen,
  oscCh1Probe,
  oscCh2Probe,
  oscGndProbe,
  psuOpen,
  psuCh1PosProbe,
  psuCh1NegProbe,
  psuCh2PosProbe,
  psuCh2NegProbe,
  wireStart,
  moveTick,
}) => {
  const [coords, setCoords] = useState<{
    redPlug: Point | null;
    comPlug: Point | null;
    redTarget: Point | null;
    comTarget: Point | null;
    fgOutPlug: Point | null;
    fgGndPlug: Point | null;
    fgOutTarget: Point | null;
    fgGndTarget: Point | null;
    oscCh1Plug: Point | null;
    oscCh2Plug: Point | null;
    oscGndPlug: Point | null;
    oscCh1Target: Point | null;
    oscCh2Target: Point | null;
    oscGndTarget: Point | null;
    psuCh1PosPlug: Point | null;
    psuCh1NegPlug: Point | null;
    psuCh2PosPlug: Point | null;
    psuCh2NegPlug: Point | null;
    psuCh1PosTarget: Point | null;
    psuCh1NegTarget: Point | null;
    psuCh2PosTarget: Point | null;
    psuCh2NegTarget: Point | null;
  }>({
    redPlug: null,
    comPlug: null,
    redTarget: null,
    comTarget: null,
    fgOutPlug: null,
    fgGndPlug: null,
    fgOutTarget: null,
    fgGndTarget: null,
    oscCh1Plug: null,
    oscCh2Plug: null,
    oscGndPlug: null,
    oscCh1Target: null,
    oscCh2Target: null,
    oscGndTarget: null,
    psuCh1PosPlug: null,
    psuCh1NegPlug: null,
    psuCh2PosPlug: null,
    psuCh2NegPlug: null,
    psuCh1PosTarget: null,
    psuCh1NegTarget: null,
    psuCh2PosTarget: null,
    psuCh2NegTarget: null,
  });

  const previewRef = useRef<SVGPathElement | null>(null);
  const previewShadowRef = useRef<SVGPathElement | null>(null);

  const measure = useCallback(() => {
    const getPlugBottom = (sel: string): Point | null => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return { x: r.left + r.width / 2, y: r.bottom - 1 };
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

    setCoords({
      redPlug: getPlugBottom('[data-probe-plug="dmm:red"]'),
      comPlug: getPlugBottom('[data-probe-plug="dmm:com"]'),
      redTarget: getHoleCenter(redProbe),
      comTarget: getHoleCenter(comProbe),
      fgOutPlug: getPlugBottom('[data-probe-plug="fg:out"]'),
      fgGndPlug: getPlugBottom('[data-probe-plug="fg:gnd"]'),
      fgOutTarget: getHoleCenter(fgOutProbe),
      fgGndTarget: getHoleCenter(fgGndProbe),
      oscCh1Plug: getPlugBottom('[data-probe-plug="osc:ch1"]'),
      oscCh2Plug: getPlugBottom('[data-probe-plug="osc:ch2"]'),
      oscGndPlug: getPlugBottom('[data-probe-plug="osc:gnd"]'),
      oscCh1Target: getHoleCenter(oscCh1Probe),
      oscCh2Target: getHoleCenter(oscCh2Probe),
      oscGndTarget: getHoleCenter(oscGndProbe),
      psuCh1PosPlug: getPlugBottom('[data-probe-plug="psu:ch1_pos"]'),
      psuCh1NegPlug: getPlugBottom('[data-probe-plug="psu:ch1_neg"]'),
      psuCh2PosPlug: getPlugBottom('[data-probe-plug="psu:ch2_pos"]'),
      psuCh2NegPlug: getPlugBottom('[data-probe-plug="psu:ch2_neg"]'),
      psuCh1PosTarget: getHoleCenter(psuCh1PosProbe),
      psuCh1NegTarget: getHoleCenter(psuCh1NegProbe),
      psuCh2PosTarget: getHoleCenter(psuCh2PosProbe),
      psuCh2NegTarget: getHoleCenter(psuCh2NegProbe),
    });
  }, [
    redProbe,
    comProbe,
    fgOutProbe,
    fgGndProbe,
    oscCh1Probe,
    oscCh2Probe,
    oscGndProbe,
    psuCh1PosProbe,
    psuCh1NegProbe,
    psuCh2PosProbe,
    psuCh2NegProbe,
  ]);

  const hasAnyActive = dmmOpen || fgOpen || oscOpen || psuOpen || Boolean(wireStart);

  useLayoutEffect(() => {
    if (!hasAnyActive) return;
    const raf = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [
    hasAnyActive,
    dmmOpen,
    fgOpen,
    oscOpen,
    psuOpen,
    redProbe,
    comProbe,
    fgOutProbe,
    fgGndProbe,
    oscCh1Probe,
    oscCh2Probe,
    oscGndProbe,
    psuCh1PosProbe,
    psuCh1NegProbe,
    psuCh2PosProbe,
    psuCh2NegProbe,
    moveTick,
    measure,
  ]);

  const previewPlug =
    wireStart === 'dmm:red'
      ? coords.redPlug
      : wireStart === 'dmm:com'
        ? coords.comPlug
        : wireStart === 'fg:out'
          ? coords.fgOutPlug
          : wireStart === 'fg:gnd'
            ? coords.fgGndPlug
            : wireStart === 'osc:ch1'
              ? coords.oscCh1Plug
              : wireStart === 'osc:ch2'
                ? coords.oscCh2Plug
                : wireStart === 'osc:gnd'
                  ? coords.oscGndPlug
                  : wireStart === 'psu:ch1_pos'
                    ? coords.psuCh1PosPlug
                    : wireStart === 'psu:ch1_neg'
                      ? coords.psuCh1NegPlug
                      : wireStart === 'psu:ch2_pos'
                        ? coords.psuCh2PosPlug
                        : wireStart === 'psu:ch2_neg'
                          ? coords.psuCh2NegPlug
                          : null;

  const previewColor =
    wireStart === 'dmm:red' || wireStart === 'psu:ch1_pos'
      ? '#ef4444'
      : wireStart === 'psu:ch2_pos'
        ? '#f97316'
        : wireStart === 'fg:out'
          ? '#f59e0b'
          : wireStart === 'osc:ch1'
            ? '#eab308'
            : wireStart === 'osc:ch2'
              ? '#0ea5e9'
              : '#1f2937';

  useEffect(() => {
    if (!previewPlug) return;

    const onMove = (e: PointerEvent) => {
      const d = buildProbeCablePath(previewPlug, { x: e.clientX, y: e.clientY });
      previewShadowRef.current?.setAttribute('d', d);
      previewRef.current?.setAttribute('d', d);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [previewPlug]);

  const cables = [
    dmmOpen && coords.comPlug && coords.comTarget
      ? { key: 'dmm-com', plug: coords.comPlug, target: coords.comTarget, color: '#1f2937' }
      : null,
    dmmOpen && coords.redPlug && coords.redTarget
      ? { key: 'dmm-red', plug: coords.redPlug, target: coords.redTarget, color: '#dc2626' }
      : null,
    fgOpen && coords.fgGndPlug && coords.fgGndTarget
      ? { key: 'fg-gnd', plug: coords.fgGndPlug, target: coords.fgGndTarget, color: '#334155' }
      : null,
    fgOpen && coords.fgOutPlug && coords.fgOutTarget
      ? { key: 'fg-out', plug: coords.fgOutPlug, target: coords.fgOutTarget, color: '#d97706' }
      : null,
    oscOpen && coords.oscGndPlug && coords.oscGndTarget
      ? { key: 'osc-gnd', plug: coords.oscGndPlug, target: coords.oscGndTarget, color: '#334155' }
      : null,
    oscOpen && coords.oscCh1Plug && coords.oscCh1Target
      ? { key: 'osc-ch1', plug: coords.oscCh1Plug, target: coords.oscCh1Target, color: '#eab308' }
      : null,
    oscOpen && coords.oscCh2Plug && coords.oscCh2Target
      ? { key: 'osc-ch2', plug: coords.oscCh2Plug, target: coords.oscCh2Target, color: '#0ea5e9' }
      : null,
    psuOpen && coords.psuCh1NegPlug && coords.psuCh1NegTarget
      ? { key: 'psu-ch1-neg', plug: coords.psuCh1NegPlug, target: coords.psuCh1NegTarget, color: '#1f2937' }
      : null,
    psuOpen && coords.psuCh1PosPlug && coords.psuCh1PosTarget
      ? { key: 'psu-ch1-pos', plug: coords.psuCh1PosPlug, target: coords.psuCh1PosTarget, color: '#ef4444' }
      : null,
    psuOpen && coords.psuCh2NegPlug && coords.psuCh2NegTarget
      ? { key: 'psu-ch2-neg', plug: coords.psuCh2NegPlug, target: coords.psuCh2NegTarget, color: '#334155' }
      : null,
    psuOpen && coords.psuCh2PosPlug && coords.psuCh2PosTarget
      ? { key: 'psu-ch2-pos', plug: coords.psuCh2PosPlug, target: coords.psuCh2PosTarget, color: '#f97316' }
      : null,
  ].filter(Boolean) as { key: string; plug: Point; target: Point; color: string }[];

  if (!hasAnyActive) return null;

  return (
    <svg className="probe-cable-overlay" aria-hidden="true">
      {cables.map((c) => {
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

      {previewPlug && (
        <g>
          <path
            ref={previewShadowRef}
            d={`M ${previewPlug.x} ${previewPlug.y} L ${previewPlug.x} ${previewPlug.y}`}
            fill="none"
            stroke="rgba(0, 0, 0, 0.35)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            ref={previewRef}
            d={`M ${previewPlug.x} ${previewPlug.y} L ${previewPlug.x} ${previewPlug.y}`}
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
