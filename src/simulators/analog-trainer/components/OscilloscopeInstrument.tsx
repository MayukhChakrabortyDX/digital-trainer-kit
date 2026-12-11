import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { JumperWire } from '../../ic-trainer/types/trainer';
import type {
  ScopeChannelConfig,
  ScopeConfig,
  ScopeCoupling,
} from '../engine/oscilloscopeEngine';
import { useAnalogScopeWorker } from '../engine/useAnalogWorker';
import type { PlacedAnalogComponent } from '../types/analog';
import type { FunctionGeneratorConfig } from './FunctionGeneratorInstrument';
import type { PowerSupplyConfig } from './PowerSupplyInstrument';

const TIME_STEPS: { sec: number; label: string }[] = [
  { sec: 10e-6, label: '10µs' },
  { sec: 25e-6, label: '25µs' },
  { sec: 50e-6, label: '50µs' },
  { sec: 100e-6, label: '100µs' },
  { sec: 250e-6, label: '250µs' },
  { sec: 500e-6, label: '500µs' },
  { sec: 1e-3, label: '1ms' },
  { sec: 2.5e-3, label: '2.5ms' },
  { sec: 5e-3, label: '5ms' },
  { sec: 10e-3, label: '10ms' },
  { sec: 25e-3, label: '25ms' },
  { sec: 50e-3, label: '50ms' },
];

const VOLT_STEPS = [0.2, 0.5, 1, 2, 5, 10];
const COUPLINGS: ScopeCoupling[] = ['DC', 'AC', 'GND'];

type KnobKind = 'vpos' | 'volts' | 'sec' | 'trig';

function formatHoleShort(nodeId: string | null): string {
  if (!nodeId) return 'OPEN';
  const [b, r, c] = nodeId.split(':');
  return `${b.toUpperCase()} ${r}${c}`;
}

function formatFreqCompact(hz: number): string {
  if (hz <= 0) return '—';
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(2)}MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(1)}kHz`;
  return `${hz.toFixed(0)}Hz`;
}

function traceToSvgPath(
  samples: number[],
  voltsPerDiv: number,
  offsetDiv: number
): string {
  const w = 280;
  const h = 168;
  const pxPerDivY = h / 8;
  const centerY = h / 2 - offsetDiv * pxPerDivY;

  return samples
    .map((v, i) => {
      const x = (i / Math.max(1, samples.length - 1)) * w;
      const y = Math.max(2, Math.min(h - 2, centerY - (v / voltsPerDiv) * pxPerDivY));
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

interface OscilloscopeInstrumentProps {
  isOpen: boolean;
  onClose: () => void;
  onMove?: () => void;
  config: ScopeConfig;
  onChange: (next: ScopeConfig) => void;
  placedComponents: PlacedAnalogComponent[];
  wires: JumperWire[];
  fgConfig: FunctionGeneratorConfig;
  psuConfig: PowerSupplyConfig;
  wireStart: string | null;
  onStartProbeWire: (jackId: 'osc:ch1' | 'osc:ch2' | 'osc:gnd') => void;
  onClearProbes: () => void;
}

export const OscilloscopeInstrument: React.FC<OscilloscopeInstrumentProps> = ({
  isOpen,
  onClose,
  onMove,
  config,
  onChange,
  placedComponents,
  wires,
  fgConfig,
  psuConfig,
  wireStart,
  onStartProbeWire,
  onClearProbes,
}) => {
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 480, y: 370 });
  const [activeCh, setActiveCh] = useState<'ch1' | 'ch2'>('ch1');
  const [menuTab, setMenuTab] = useState<string>('DISPLAY');
  const [scopePhaseSec, setScopePhaseSec] = useState<number>(0);
  const [knobDeg, setKnobDeg] = useState<Record<KnobKind, number>>({
    vpos: 0,
    volts: 0,
    sec: 0,
    trig: 0,
  });

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const knobDragRef = useRef<{
    kind: KnobKind;
    cx: number;
    cy: number;
    lastRad: number;
    accumDeg: number;
  } | null>(null);

  const configRef = useRef(config);
  const onChangeRef = useRef(onChange);
  const activeChRef = useRef(activeCh);
  useEffect(() => {
    configRef.current = config;
    onChangeRef.current = onChange;
    activeChRef.current = activeCh;
  }, [config, onChange, activeCh]);

  const stepKnob = useRef((kind: KnobKind, dir: 1 | -1) => {
    const cfg = configRef.current;
    const chKey = activeChRef.current;
    setKnobDeg((prev) => ({ ...prev, [kind]: prev[kind] + dir * 24 }));

    if (kind === 'sec') {
      const idx = TIME_STEPS.findIndex(
        (t) => Math.abs(t.sec - cfg.timePerDivSec) < 1e-9
      );
      const curr = idx >= 0 ? idx : 4;
      const nextIdx = Math.max(0, Math.min(TIME_STEPS.length - 1, curr + dir));
      onChangeRef.current({ ...cfg, timePerDivSec: TIME_STEPS[nextIdx].sec });
    } else if (kind === 'volts') {
      const ch = cfg[chKey];
      const idx = VOLT_STEPS.indexOf(ch.voltsPerDiv);
      const nextIdx = Math.max(0, Math.min(VOLT_STEPS.length - 1, idx + dir));
      onChangeRef.current({
        ...cfg,
        [chKey]: { ...ch, voltsPerDiv: VOLT_STEPS[nextIdx] },
      });
    } else if (kind === 'vpos') {
      const ch = cfg[chKey];
      const nextOffset = Math.max(-3.5, Math.min(3.5, +(ch.offsetDiv + dir * 0.25).toFixed(2)));
      onChangeRef.current({
        ...cfg,
        [chKey]: { ...ch, offsetDiv: nextOffset },
      });
    } else if (kind === 'trig') {
      const nextLvl = Math.max(-5, Math.min(5, +(cfg.triggerLevelV + dir * 0.2).toFixed(1)));
      onChangeRef.current({ ...cfg, triggerLevelV: nextLvl });
    }
  });

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (knobDragRef.current) {
        const kd = knobDragRef.current;
        const rad = Math.atan2(e.clientY - kd.cy, e.clientX - kd.cx);
        let dRad = rad - kd.lastRad;
        if (dRad > Math.PI) dRad -= Math.PI * 2;
        if (dRad < -Math.PI) dRad += Math.PI * 2;
        kd.lastRad = rad;
        kd.accumDeg += (dRad * 180) / Math.PI;
        while (kd.accumDeg >= 18) {
          kd.accumDeg -= 18;
          stepKnob.current(kd.kind, 1);
        }
        while (kd.accumDeg <= -18) {
          kd.accumDeg += 18;
          stepKnob.current(kd.kind, -1);
        }
        return;
      }
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setPos({
        x: Math.max(8, Math.min(window.innerWidth - 610, dragRef.current.origX + dx)),
        y: Math.max(8, Math.min(window.innerHeight - 80, dragRef.current.origY + dy)),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      knobDragRef.current = null;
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

  const hasAcSignal = Boolean(fgConfig.outputOn && fgConfig.outHole && fgConfig.gndHole);

  useEffect(() => {
    if (!isOpen || !config.running || !hasAcSignal) return;
    const timer = window.setInterval(() => {
      setScopePhaseSec((p) => p + config.timePerDivSec * 0.15);
    }, 60);
    return () => window.clearInterval(timer);
  }, [isOpen, config.running, config.timePerDivSec, hasAcSignal]);

  const { ch1Trace, ch2Trace } = useAnalogScopeWorker({
    enabled: isOpen,
    components: placedComponents,
    wires,
    fg: fgConfig,
    psu: psuConfig,
    scope: config,
    phaseShiftSec: scopePhaseSec,
  });

  if (!isOpen) return null;

  const update = (patch: Partial<ScopeConfig>) => onChange({ ...config, ...patch });

  const updateCh = (which: 'ch1' | 'ch2', patch: Partial<ScopeChannelConfig>) =>
    update({ [which]: { ...config[which], ...patch } });

  const startKnobDrag = (kind: KnobKind, e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    knobDragRef.current = {
      kind,
      cx,
      cy,
      lastRad: Math.atan2(e.clientY - cy, e.clientX - cx),
      accumDeg: 0,
    };
  };

  const handleAutoSet = () => {
    const peak = Math.max(
      ch1Trace.vmax - ch1Trace.vmin,
      ch2Trace.vmax - ch2Trace.vmin,
      2
    );
    const targetV = peak / 4;
    const pickedV = VOLT_STEPS.find((v) => v >= targetV) ?? 5;
    const f = ch1Trace.freqHz || ch2Trace.freqHz || 1000;
    const targetT = 2 / (f * 10);
    const pickedT =
      TIME_STEPS.find((t) => t.sec >= targetT)?.sec ?? TIME_STEPS[4].sec;

    update({
      running: true,
      timePerDivSec: pickedT,
      ch1: { ...config.ch1, voltsPerDiv: pickedV, offsetDiv: 0 },
      ch2: { ...config.ch2, voltsPerDiv: pickedV, offsetDiv: 0 },
    });
  };

  const handleDefault = () => {
    update({
      running: true,
      timePerDivSec: 500e-6,
      triggerSource: 'CH1',
      triggerEdge: 'RISING',
      triggerLevelV: 0,
      ch1: { ...config.ch1, enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0 },
      ch2: { ...config.ch2, enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0 },
    });
  };

  const timeMeta =
    TIME_STEPS.find((t) => Math.abs(t.sec - config.timePerDivSec) < 1e-9) ??
    TIME_STEPS[4];

  const trigCh = config.triggerSource === 'CH1' ? config.ch1 : config.ch2;
  const trigY = Math.max(
    4,
    Math.min(
      164,
      84 - trigCh.offsetDiv * (168 / 8) - (config.triggerLevelV / trigCh.voltsPerDiv) * (168 / 8)
    )
  );
  const ch1GndY = Math.max(6, Math.min(162, 84 - config.ch1.offsetDiv * (168 / 8)));
  const ch2GndY = Math.max(6, Math.min(162, 84 - config.ch2.offsetDiv * (168 / 8)));

  const ch1Path = config.ch1.enabled
    ? traceToSvgPath(ch1Trace.samples, config.ch1.voltsPerDiv, config.ch1.offsetDiv)
    : '';
  const ch2Path = config.ch2.enabled
    ? traceToSvgPath(ch2Trace.samples, config.ch2.voltsPerDiv, config.ch2.offsetDiv)
    : '';

  const actCfg = config[activeCh];

  return (
    <div
      className="dso-standalone"
      style={{ left: pos.x, top: pos.y }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement;
        if (target.closest('button, input')) return;
        e.preventDefault();
        e.stopPropagation();
        dragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          origX: pos.x,
          origY: pos.y,
        };
      }}
      title="Drag Oscilloscope chassis to move"
    >
      <div className="dso-chassis">
        {/* Top Bezel Header */}
        <div className="dds-top-bar">
          <div className="dds-brand-group">
            <span className="dds-brand">UIT-TECH</span>
            <span className="dds-model">DSO-2100CEX+</span>
          </div>
          <span className="dds-subtitle">DIGITAL STORAGE OSCILLOSCOPE • 100MHz 1GS/s</span>
          <button
            type="button"
            className="dds-close-btn"
            onClick={onClose}
            title="Close Oscilloscope"
            aria-label="Close Oscilloscope"
          >
            ✕
          </button>
        </div>

        {/* Benchtop Dual-Pane Body */}
        <div className="dso-bench-body">
          {/* LEFT: Widescreen LCD + Softkeys F1-F5 */}
          <div className="dso-left-unit">
            <div className="dso-lcd-row">
              <div className="dso-screen">
                {/* LCD Top Status Strip */}
                <div className="dso-screen-top">
                  <span className={`dso-run-pill ${config.running ? 'run' : 'stop'}`}>
                    {config.running ? "TRIG'D" : 'STOP'}
                  </span>
                  <span className="dso-top-meta">
                    <b>M</b> {timeMeta.label}
                  </span>
                  <span className="dso-top-meta">
                    <b>T</b> {config.triggerSource}{' '}
                    {config.triggerEdge === 'RISING' ? '↑' : '↓'}{' '}
                    {config.triggerLevelV.toFixed(1)}V
                  </span>
                  <span className="dso-lcd-tab">{menuTab}</span>
                </div>

                {/* 10x8 Graticule SVG */}
                <svg className="dso-grid-svg" viewBox="0 0 280 168">
                  {Array.from({ length: 9 }, (_, i) => {
                    const x = ((i + 1) / 10) * 280;
                    return (
                      <line
                        key={`vx-${i}`}
                        x1={x}
                        y1="0"
                        x2={x}
                        y2="168"
                        stroke={i === 4 ? '#334155' : '#162032'}
                        strokeDasharray={i === 4 ? undefined : '2 2'}
                      />
                    );
                  })}
                  {Array.from({ length: 7 }, (_, i) => {
                    const y = ((i + 1) / 8) * 168;
                    return (
                      <line
                        key={`hy-${i}`}
                        x1="0"
                        y1={y}
                        x2="280"
                        y2={y}
                        stroke={i === 3 ? '#334155' : '#162032'}
                        strokeDasharray={i === 3 ? undefined : '2 2'}
                      />
                    );
                  })}

                  {/* Ground Reference Markers on Left Edge */}
                  {config.ch1.enabled && (
                    <text x="2" y={ch1GndY + 3} fontSize="7" fill="#facc15" fontWeight="bold">
                      1▸
                    </text>
                  )}
                  {config.ch2.enabled && (
                    <text x="2" y={ch2GndY + 3} fontSize="7" fill="#38bdf8" fontWeight="bold">
                      2▸
                    </text>
                  )}

                  {/* Trigger Level Dashed Line & Right Marker */}
                  <line
                    x1="0"
                    y1={trigY}
                    x2="280"
                    y2={trigY}
                    stroke="#f97316"
                    strokeWidth="0.7"
                    strokeDasharray="3 3"
                    opacity="0.65"
                  />
                  <text x="270" y={trigY + 3} fontSize="7" fill="#f97316" fontWeight="bold">
                    ◂T
                  </text>

                  {/* CH1 Yellow Trace */}
                  {ch1Path && (
                    <path
                      d={ch1Path}
                      fill="none"
                      stroke="#facc15"
                      strokeWidth="1.75"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* CH2 Cyan Trace */}
                  {ch2Path && (
                    <path
                      d={ch2Path}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="1.75"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>

                {/* LCD Bottom Channel & Measurement Strip */}
                <div className="dso-meas-bar">
                  <div className={`dso-meas ch1 ${config.ch1.enabled ? '' : 'off'}`}>
                    <span className="dso-ch-badge ch1">1</span>
                    <span>
                      {config.ch1.enabled
                        ? `${config.ch1.coupling} ${config.ch1.voltsPerDiv}V • ${ch1Trace.vpp.toFixed(2)}Vpp • ${formatFreqCompact(ch1Trace.freqHz)}`
                        : 'OFF'}
                    </span>
                  </div>
                  <div className={`dso-meas ch2 ${config.ch2.enabled ? '' : 'off'}`}>
                    <span className="dso-ch-badge ch2">2</span>
                    <span>
                      {config.ch2.enabled
                        ? `${config.ch2.coupling} ${config.ch2.voltsPerDiv}V • ${ch2Trace.vpp.toFixed(2)}Vpp • ${formatFreqCompact(ch2Trace.freqHz)}`
                        : 'OFF'}
                    </span>
                  </div>
                </div>
              </div>

              {/* F1-F5 Softkeys Vertical Column */}
              <div className="dso-softkeys">
                <button
                  type="button"
                  className="dso-fkey prtsc"
                  onClick={handleAutoSet}
                  title="Auto-Scale Waveform"
                >
                  AUTO
                </button>
                <button
                  type="button"
                  className="dso-fkey"
                  onClick={() => setMenuTab(menuTab === 'DISPLAY' ? 'MEASURE' : 'DISPLAY')}
                >
                  MENU
                </button>
                <button
                  type="button"
                  className="dso-fkey"
                  onClick={() => {
                    const idx = COUPLINGS.indexOf(actCfg.coupling);
                    updateCh(activeCh, {
                      coupling: COUPLINGS[(idx + 1) % COUPLINGS.length],
                    });
                  }}
                  title={`Cycle ${activeCh.toUpperCase()} Coupling (${actCfg.coupling})`}
                >
                  F1
                  <small>{actCfg.coupling}</small>
                </button>
                <button
                  type="button"
                  className="dso-fkey"
                  onClick={() => updateCh(activeCh, { enabled: !actCfg.enabled })}
                  title={`Toggle ${activeCh.toUpperCase()} ON/OFF`}
                >
                  F2
                  <small>{actCfg.enabled ? 'ON' : 'OFF'}</small>
                </button>
                <button
                  type="button"
                  className="dso-fkey"
                  onClick={() => updateCh(activeCh, { offsetDiv: 0 })}
                  title={`Center ${activeCh.toUpperCase()} Vertical Position`}
                >
                  F3
                  <small>ZERO</small>
                </button>
                <button
                  type="button"
                  className="dso-fkey"
                  onClick={() =>
                    update({
                      triggerSource: config.triggerSource === 'CH1' ? 'CH2' : 'CH1',
                    })
                  }
                  title="Switch Trigger Source"
                >
                  F4
                  <small>{config.triggerSource}</small>
                </button>
                <button
                  type="button"
                  className="dso-fkey"
                  onClick={() =>
                    update({
                      triggerEdge:
                        config.triggerEdge === 'RISING' ? 'FALLING' : 'RISING',
                    })
                  }
                  title="Toggle Trigger Edge"
                >
                  F5
                  <small>{config.triggerEdge === 'RISING' ? 'RISE' : 'FALL'}</small>
                </button>
              </div>
            </div>

            {/* Bottom Bezel Footer: USB Port Aesthetic + Detach Probes */}
            <div className="dso-left-footer">
              <div className="dso-usb-port" title="USB Host">
                <span className="dso-usb-tongue" />
              </div>
              <span className="dso-active-ind">
                ACTIVE:{' '}
                <strong className={activeCh}>
                  {activeCh.toUpperCase()} ({actCfg.voltsPerDiv}V/div)
                </strong>
              </span>
              <button
                type="button"
                className="dmm-clr-probes dso-detach-btn"
                onClick={onClearProbes}
                disabled={!config.ch1.probeHole && !config.ch2.probeHole && !config.gndHole}
                title="Detach Oscilloscope probes"
              >
                DETACH PROBES
              </button>
            </div>
          </div>

          {/* RIGHT: Hardware Control Panel + 3 BNC Jacks */}
          <div className="dso-right-panel">
            {/* Top Utility & Run/Auto Button Matrix */}
            <div className="dso-btn-matrix">
              <button type="button" className="dso-hw-btn" onClick={() => setMenuTab('MEASURE')}>
                MEASURE
              </button>
              <button type="button" className="dso-hw-btn" onClick={() => setMenuTab('ACQUIRE')}>
                ACQUIRE
              </button>
              <button type="button" className="dso-hw-btn" onClick={() => setMenuTab('STORAGE')}>
                STORAGE
              </button>
              <button
                type="button"
                className={`dso-hw-btn runstop ${config.running ? 'run' : 'stop'}`}
                onClick={() => update({ running: !config.running })}
              >
                RUN/STOP
              </button>

              <button type="button" className="dso-hw-btn" onClick={() => setMenuTab('CURSOR')}>
                CURSOR
              </button>
              <button type="button" className="dso-hw-btn" onClick={() => setMenuTab('DISPLAY')}>
                DISPLAY
              </button>
              <button type="button" className="dso-hw-btn" onClick={() => setMenuTab('UTILITY')}>
                UTILITY
              </button>
              <button type="button" className="dso-hw-btn auto" onClick={handleAutoSet}>
                AUTO
              </button>
            </div>

            {/* 3-Column Knobs: VERTICAL | HORIZONTAL | TRIGGER */}
            <div className="dso-knob-columns">
              {/* VERTICAL */}
              <div className="dso-knob-col">
                <span className="dso-col-hdr">VERTICAL</span>
                <span className="dso-sub-lbl">POSITION</span>
                <button
                  type="button"
                  className="dds-encoder-knob dso-knob-sm"
                  onMouseDown={(e) => startKnobDrag('vpos', e)}
                  onWheel={(e) => {
                    e.preventDefault();
                    stepKnob.current('vpos', e.deltaY < 0 ? 1 : -1);
                  }}
                  onClick={() => stepKnob.current('vpos', 1)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    stepKnob.current('vpos', -1);
                  }}
                  title="Drag/scroll to shift vertical position"
                >
                  <span
                    className="dds-encoder-cap"
                    style={{ transform: `rotate(${knobDeg.vpos}deg)` }}
                  >
                    <span className="dds-encoder-dimple" />
                  </span>
                </button>

                <div className="dso-ch-sel-row">
                  <button
                    type="button"
                    className={`dso-ch-sel ch1 ${activeCh === 'ch1' ? 'active' : ''}`}
                    onClick={() => setActiveCh('ch1')}
                    title="Select CH1 for Vertical Knobs"
                  >
                    CH1
                  </button>
                  <button
                    type="button"
                    className={`dso-ch-sel ch2 ${activeCh === 'ch2' ? 'active' : ''}`}
                    onClick={() => setActiveCh('ch2')}
                    title="Select CH2 for Vertical Knobs"
                  >
                    CH2
                  </button>
                </div>

                <span className="dso-sub-lbl">VOLTS/DIV</span>
                <button
                  type="button"
                  className="dds-encoder-knob dso-knob-lg"
                  onMouseDown={(e) => startKnobDrag('volts', e)}
                  onWheel={(e) => {
                    e.preventDefault();
                    stepKnob.current('volts', e.deltaY < 0 ? 1 : -1);
                  }}
                  onClick={() => stepKnob.current('volts', 1)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    stepKnob.current('volts', -1);
                  }}
                  title="Drag/scroll to adjust VOLTS/DIV"
                >
                  <span
                    className="dds-encoder-cap"
                    style={{ transform: `rotate(${knobDeg.volts}deg)` }}
                  >
                    <span className="dds-encoder-dimple" />
                  </span>
                </button>
              </div>

              {/* HORIZONTAL */}
              <div className="dso-knob-col">
                <span className="dso-col-hdr">HORIZONTAL</span>
                <span className="dso-sub-lbl">RESET</span>
                <button
                  type="button"
                  className="dso-hw-btn dso-mid-btn"
                  onClick={() =>
                    update({
                      triggerLevelV: 0,
                      ch1: { ...config.ch1, offsetDiv: 0 },
                      ch2: { ...config.ch2, offsetDiv: 0 },
                    })
                  }
                  title="Set all offsets & trigger to zero"
                >
                  SET ZERO
                </button>
                <button
                  type="button"
                  className="dso-hw-btn dso-mid-btn"
                  onClick={() => setMenuTab('HORI')}
                >
                  HORI MENU
                </button>

                <span className="dso-sub-lbl">SEC/DIV</span>
                <button
                  type="button"
                  className="dds-encoder-knob dso-knob-lg"
                  onMouseDown={(e) => startKnobDrag('sec', e)}
                  onWheel={(e) => {
                    e.preventDefault();
                    stepKnob.current('sec', e.deltaY < 0 ? 1 : -1);
                  }}
                  onClick={() => stepKnob.current('sec', 1)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    stepKnob.current('sec', -1);
                  }}
                  title="Drag/scroll to adjust SEC/DIV"
                >
                  <span
                    className="dds-encoder-cap"
                    style={{ transform: `rotate(${knobDeg.sec}deg)` }}
                  >
                    <span className="dds-encoder-dimple" />
                  </span>
                </button>
              </div>

              {/* TRIGGER */}
              <div className="dso-knob-col">
                <span className="dso-col-hdr">TRIGGER</span>
                <span className="dso-sub-lbl">LEVEL</span>
                <button
                  type="button"
                  className="dds-encoder-knob dso-knob-sm"
                  onMouseDown={(e) => startKnobDrag('trig', e)}
                  onWheel={(e) => {
                    e.preventDefault();
                    stepKnob.current('trig', e.deltaY < 0 ? 1 : -1);
                  }}
                  onClick={() => stepKnob.current('trig', 1)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    stepKnob.current('trig', -1);
                  }}
                  title="Drag/scroll to adjust Trigger Level"
                >
                  <span
                    className="dds-encoder-cap"
                    style={{ transform: `rotate(${knobDeg.trig}deg)` }}
                  >
                    <span className="dds-encoder-dimple" />
                  </span>
                </button>

                <button
                  type="button"
                  className="dso-hw-btn dso-mid-btn"
                  onClick={() =>
                    update({
                      triggerEdge:
                        config.triggerEdge === 'RISING' ? 'FALLING' : 'RISING',
                    })
                  }
                  title="Toggle Trigger Edge"
                >
                  TRIG {config.triggerEdge === 'RISING' ? '↑' : '↓'}
                </button>
                <button
                  type="button"
                  className="dso-hw-btn dso-mid-btn default"
                  onClick={handleDefault}
                  title="Restore Default Setup"
                >
                  DEFAULT
                </button>
              </div>
            </div>

            {/* Bottom 3 BNC Jacks: CH1 | CH2 | GND */}
            <div className="dso-bnc-bay">
              <button
                type="button"
                data-node-id="osc:ch1"
                className={`dds-bnc-btn ${wireStart === 'osc:ch1' ? 'armed' : ''}`}
                onClick={() => onStartProbeWire('osc:ch1')}
                title={`CH1 Probe: ${formatHoleShort(config.ch1.probeHole)} • Click then click breadboard hole`}
              >
                <span className="dds-bnc-tag ch1">1</span>
                <span className="dds-bnc-outer dso-bnc-ch1" data-probe-plug="osc:ch1">
                  <span className="dds-bnc-ring">
                    <span className="dds-bnc-pin" />
                  </span>
                </span>
                <span className="dds-bnc-hole">{formatHoleShort(config.ch1.probeHole)}</span>
              </button>

              <button
                type="button"
                data-node-id="osc:ch2"
                className={`dds-bnc-btn ${wireStart === 'osc:ch2' ? 'armed' : ''}`}
                onClick={() => onStartProbeWire('osc:ch2')}
                title={`CH2 Probe: ${formatHoleShort(config.ch2.probeHole)} • Click then click breadboard hole`}
              >
                <span className="dds-bnc-tag ch2">2</span>
                <span className="dds-bnc-outer dso-bnc-ch2" data-probe-plug="osc:ch2">
                  <span className="dds-bnc-ring">
                    <span className="dds-bnc-pin" />
                  </span>
                </span>
                <span className="dds-bnc-hole">{formatHoleShort(config.ch2.probeHole)}</span>
              </button>

              <button
                type="button"
                data-node-id="osc:gnd"
                className={`dds-bnc-btn ${wireStart === 'osc:gnd' ? 'armed' : ''}`}
                onClick={() => onStartProbeWire('osc:gnd')}
                title={`Scope GND: ${formatHoleShort(config.gndHole)} • Click then click breadboard hole`}
              >
                <span className="dds-bnc-tag">GND</span>
                <span className="dds-bnc-outer" data-probe-plug="osc:gnd">
                  <span className="dds-bnc-ring">
                    <span className="dds-bnc-pin" />
                  </span>
                </span>
                <span className="dds-bnc-hole">{formatHoleShort(config.gndHole)}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
