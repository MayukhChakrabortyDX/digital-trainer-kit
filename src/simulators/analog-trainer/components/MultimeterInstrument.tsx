import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  MultimeterMode,
  MultimeterReading,
  MultimeterSubMode,
} from '../engine/analogSolver';

const MODES: { id: MultimeterMode; short: string; angle: number; title: string }[] = [
  { id: 'OFF', short: 'OFF', angle: -126, title: 'Power Off' },
  { id: 'VOLT', short: 'V', angle: -90, title: 'Voltage (DC / AC)' },
  { id: 'MV', short: 'mV', angle: -54, title: 'Millivolts (mV)' },
  { id: 'AMP', short: 'mA', angle: -18, title: 'Current (mA / A)' },
  { id: 'OHM', short: 'Ω', angle: 18, title: 'Resistance / Continuity' },
  { id: 'DIODE', short: '▶|', angle: 54, title: 'Diode / LED / BJT Junction' },
  { id: 'CAP', short: '–||–', angle: 90, title: 'Capacitance (nF / µF)' },
  { id: 'HZ', short: 'Hz', angle: 126, title: 'Frequency / Duty Cycle' },
];

function formatHoleShort(nodeId: string | null): string {
  if (!nodeId) return 'OPEN';
  const [b, r, c] = nodeId.split(':');
  return `${b.toUpperCase()} ${r}${c}`;
}

interface MultimeterInstrumentProps {
  isOpen: boolean;
  onClose: () => void;
  onMove?: () => void;
  mode: MultimeterMode;
  subMode: MultimeterSubMode;
  onChangeMode: (mode: MultimeterMode) => void;
  onToggleSubMode: () => void;
  reading: MultimeterReading;
  redProbe: string | null;
  comProbe: string | null;
  wireStart: string | null;
  onStartProbeWire: (jackId: 'dmm:red' | 'dmm:com') => void;
  onClearProbes: () => void;
}

export const MultimeterInstrument: React.FC<MultimeterInstrumentProps> = ({
  isOpen,
  onClose,
  onMove,
  mode,
  subMode,
  onChangeMode,
  onToggleSubMode,
  reading,
  redProbe,
  comProbe,
  wireStart,
  onStartProbeWire,
  onClearProbes,
}) => {
  const [heldReading, setHeldReading] = useState<MultimeterReading | null>(null);
  const [relBase, setRelBase] = useState<number | null>(null);
  const [minMaxMode, setMinMaxMode] = useState<'OFF' | 'MAX' | 'MIN'>('OFF');
  const [peakStats, setPeakStats] = useState<{ min: number; max: number } | null>(
    null
  );
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 980, y: 100 });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const dialDragRef = useRef<{
    cx: number;
    cy: number;
    moved: boolean;
  } | null>(null);
  const justDraggedDialRef = useRef<boolean>(false);
  const onChangeModeRef = useRef(onChangeMode);
  useEffect(() => {
    onChangeModeRef.current = onChangeMode;
  }, [onChangeMode]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (dialDragRef.current) {
        const { cx, cy } = dialDragRef.current;
        dialDragRef.current.moved = true;
        // Angle in degrees where 0 = top (12 o'clock), -90 = left, +90 = right
        const deg = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
        const normDeg = deg > 180 ? deg - 360 : deg;
        let closest = MODES[0];
        let bestDist = Infinity;
        for (const m of MODES) {
          const d = Math.abs(m.angle - normDeg);
          if (d < bestDist) {
            bestDist = d;
            closest = m;
          }
        }
        setHeldReading(null);
        setRelBase(null);
        setMinMaxMode('OFF');
        setPeakStats(null);
        onChangeModeRef.current(closest.id);
        return;
      }
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      const nextX = Math.max(
        8,
        Math.min(window.innerWidth - 230, dragRef.current.origX + dx)
      );
      const nextY = Math.max(
        8,
        Math.min(window.innerHeight - 80, dragRef.current.origY + dy)
      );
      setPos({ x: nextX, y: nextY });
    };
    const onUp = () => {
      dragRef.current = null;
      if (dialDragRef.current) {
        justDraggedDialRef.current = dialDragRef.current.moved;
        dialDragRef.current = null;
        window.setTimeout(() => {
          justDraggedDialRef.current = false;
        }, 0);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  useLayoutEffect(() => {
    onMove?.();
  }, [pos, isOpen, onMove]);

  // Track MIN/MAX peaks when minMaxMode is active
  const liveVal = reading.numericValue;
  const activeStats =
    minMaxMode !== 'OFF' && liveVal !== null
      ? {
          min: peakStats ? Math.min(peakStats.min, liveVal) : liveVal,
          max: peakStats ? Math.max(peakStats.max, liveVal) : liveVal,
        }
      : peakStats;

  if (!isOpen) return null;

  const activeMeta = MODES.find((m) => m.id === mode) ?? MODES[0];
  let shown = heldReading && mode !== 'OFF' ? heldReading : reading;

  if (
    !heldReading &&
    mode !== 'OFF' &&
    relBase !== null &&
    shown.numericValue !== null
  ) {
    const delta = shown.numericValue - relBase;
    shown = {
      ...shown,
      display: Math.abs(delta) < 0.0005 ? '0.000' : delta.toFixed(3),
      subLabel: `REL Δ (${relBase.toFixed(2)})`,
    };
  } else if (
    !heldReading &&
    mode !== 'OFF' &&
    minMaxMode !== 'OFF' &&
    activeStats
  ) {
    const picked =
      minMaxMode === 'MAX' ? activeStats.max : activeStats.min;
    shown = {
      ...shown,
      display: picked.toFixed(3),
      subLabel: `${minMaxMode} CAPTURE`,
    };
  }

  const resetModifiers = () => {
    setHeldReading(null);
    setRelBase(null);
    setMinMaxMode('OFF');
    setPeakStats(null);
  };

  const cycleMode = () => {
    const idx = MODES.findIndex((m) => m.id === mode);
    resetModifiers();
    onChangeMode(MODES[(idx + 1) % MODES.length].id);
  };

  const activeBars =
    mode === 'OFF' ? 0 : Math.round((shown.barPercent / 100) * 20);

  return (
    <div
      className="dmm-standalone"
      style={{ left: pos.x, top: pos.y }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement;
        if (target.closest('button')) return;
        e.preventDefault();
        e.stopPropagation();
        dragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          origX: pos.x,
          origY: pos.y,
        };
      }}
      title="Drag multimeter body to move"
    >
      <div className="dmm-holster">
        <button
          type="button"
          className="dmm-close-pill"
          onClick={onClose}
          title="Close multimeter"
          aria-label="Close multimeter"
        >
          ✕
        </button>

        <div className="dmm-body">
          {/* Top Recessed Backlit LCD + 20-Segment Bargraph */}
          <div className={`dmm-lcd ${mode === 'OFF' ? 'off' : ''}`}>
            <div className="dmm-lcd-top">
              <div className="dmm-lcd-flags">
                <span className="dmm-lcd-badge">AUTO</span>
                {(mode === 'VOLT' || mode === 'MV' || mode === 'AMP') && (
                  <span className="dmm-lcd-badge">
                    {subMode === 'SECONDARY' ? 'AC' : 'DC'}
                  </span>
                )}
                {relBase !== null && <span className="dmm-lcd-badge">Δ</span>}
                {minMaxMode !== 'OFF' && (
                  <span className="dmm-lcd-badge">{minMaxMode}</span>
                )}
                {heldReading && mode !== 'OFF' && (
                  <span className="dmm-lcd-badge">HOLD</span>
                )}
              </div>
              {shown.continuityBeep && (
                <span className="dmm-lcd-beep" title="Continuity">
                  ♪ CONT
                </span>
              )}
            </div>

            <div className="dmm-lcd-main">
              <span className="dmm-lcd-val">{shown.display || ' '}</span>
              <span className="dmm-lcd-unit">{shown.unit}</span>
            </div>

            <div className="dmm-lcd-bot">
              <div className="dmm-bargraph" aria-hidden="true">
                {Array.from({ length: 20 }, (_, i) => (
                  <span
                    key={i}
                    className={`dmm-bar-seg ${i < activeBars ? 'on' : ''}`}
                  />
                ))}
              </div>
              <span className="dmm-lcd-sub">{shown.subLabel}</span>
            </div>
          </div>

          {/* 4 Instrument Function Buttons: SELECT | REL Δ | MIN/MAX | HOLD */}
          <div className="dmm-fn-row">
            <button
              type="button"
              className="dmm-fn-btn select"
              onClick={() => {
                setHeldReading(null);
                onToggleSubMode();
              }}
              disabled={mode === 'OFF'}
              title="Switch sub-mode (DC/AC, Ω/Continuity, Hz/Duty%)"
            >
              SELECT
            </button>
            <button
              type="button"
              className={`dmm-fn-btn dark ${relBase !== null ? 'active' : ''}`}
              onClick={() =>
                setRelBase((prev) =>
                  prev !== null ? null : reading.numericValue ?? 0
                )
              }
              disabled={mode === 'OFF' || reading.numericValue === null}
              title="Relative / Zero Delta (Δ)"
            >
              REL Δ
            </button>
            <button
              type="button"
              className={`dmm-fn-btn dark ${minMaxMode !== 'OFF' ? 'active' : ''}`}
              onClick={() => {
                if (minMaxMode === 'OFF') {
                  if (reading.numericValue !== null) {
                    setPeakStats({
                      min: reading.numericValue,
                      max: reading.numericValue,
                    });
                  }
                  setMinMaxMode('MAX');
                } else if (minMaxMode === 'MAX') {
                  setMinMaxMode('MIN');
                } else {
                  setMinMaxMode('OFF');
                  setPeakStats(null);
                }
              }}
              disabled={mode === 'OFF'}
              title="Cycle MAX / MIN peak capture"
            >
              {minMaxMode === 'OFF' ? 'MAX' : minMaxMode}
            </button>
            <button
              type="button"
              className={`dmm-fn-btn hold ${heldReading ? 'active' : ''}`}
              onClick={() =>
                setHeldReading((prev) => (prev ? null : { ...reading }))
              }
              disabled={mode === 'OFF'}
              title="Freeze current reading"
            >
              HOLD
            </button>
          </div>

          {/* 8-Position Rotary Dial with Circular Arc Labels */}
          <div className="dmm-dial-ring">
            {MODES.map((m) => {
              const rad = ((m.angle - 90) * Math.PI) / 180;
              const r = 57;
              const x = 72 + r * Math.cos(rad);
              const y = 68 + r * Math.sin(rad);
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`dmm-arc-lbl ${mode === m.id ? 'active' : ''}`}
                  style={{ left: x, top: y }}
                  onClick={() => {
                    resetModifiers();
                    onChangeMode(m.id);
                  }}
                  title={m.title}
                >
                  {m.short}
                </button>
              );
            })}

            <button
              type="button"
              className="dmm-rotary-dial"
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                dialDragRef.current = {
                  cx: r.left + r.width / 2,
                  cy: r.top + r.height / 2,
                  moved: false,
                };
              }}
              onWheel={(e) => {
                e.preventDefault();
                const idx = MODES.findIndex((m) => m.id === mode);
                const dir = e.deltaY < 0 ? 1 : -1;
                resetModifiers();
                onChangeMode(MODES[(idx + dir + MODES.length) % MODES.length].id);
              }}
              onClick={() => {
                if (justDraggedDialRef.current) return;
                cycleMode();
              }}
              title="Drag dial or scroll wheel to rotate range • Click to step"
              aria-label={`Multimeter Dial: ${activeMeta.title}`}
            >
              <span
                className="dmm-dial-pointer"
                style={{ transform: `rotate(${activeMeta.angle}deg)` }}
              >
                <span className="dmm-dial-ridge" />
              </span>
            </button>
          </div>

          {/* Bottom 3 Banana Jacks (10A | COM | VΩHz) */}
          <div className="dmm-jacks-row">
            <div className="dmm-jack-slot" title="10A Fused Input">
              <span className="dmm-jack-socket">
                <span className="dmm-jack-inner" />
              </span>
              <span className="dmm-jack-lbl">10A</span>
            </div>

            <button
              type="button"
              data-node-id="dmm:com"
              className={`dmm-jack-btn com ${wireStart === 'dmm:com' ? 'armed' : ''}`}
              onClick={() => onStartProbeWire('dmm:com')}
              title={`COM (−) Probe: ${formatHoleShort(comProbe)} • Click then click any breadboard hole`}
            >
              <span className="dmm-shroud-plug com" data-probe-plug="dmm:com">
                <span className="dmm-plug-grip" />
              </span>
              <span className="dmm-jack-lbl">COM</span>
              <span className="dmm-jack-node">{formatHoleShort(comProbe)}</span>
            </button>

            <button
              type="button"
              data-node-id="dmm:red"
              className={`dmm-jack-btn red ${wireStart === 'dmm:red' ? 'armed' : ''}`}
              onClick={() => onStartProbeWire('dmm:red')}
              title={`V·Ω·Hz (+) Probe: ${formatHoleShort(redProbe)} • Click then click any breadboard hole`}
            >
              <span className="dmm-shroud-plug red" data-probe-plug="dmm:red">
                <span className="dmm-plug-grip" />
              </span>
              <span className="dmm-jack-lbl">VΩHz</span>
              <span className="dmm-jack-node">{formatHoleShort(redProbe)}</span>
            </button>
          </div>

          <button
            type="button"
            className="dmm-clr-probes"
            onClick={onClearProbes}
            disabled={!redProbe && !comProbe}
            title="Detach Multimeter probes"
          >
            DETACH PROBES
          </button>
        </div>
      </div>
    </div>
  );
};
