import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type WaveformType =
  | 'SINE'
  | 'SQUARE'
  | 'TRIANGLE'
  | 'SAWTOOTH'
  | 'PULSE'
  | 'NOISE';

export interface FunctionGeneratorConfig {
  outputOn: boolean;
  waveform: WaveformType;
  frequencyHz: number;
  amplitudeVpp: number;
  dcOffsetV: number;
  dutyPercent: number;
  load50Ohm: boolean;
  sweepOn: boolean;
  outHole: string | null;
  gndHole: string | null;
}

type ActiveParam = 'FREQ' | 'AMPL' | 'OFFSET' | 'DUTY';

const WAVEFORMS: { id: WaveformType; label: string; glyph: string }[] = [
  { id: 'SINE', label: 'Sine', glyph: '∿' },
  { id: 'SQUARE', label: 'Square', glyph: '⊓⊔' },
  { id: 'TRIANGLE', label: 'Ramp', glyph: '∧∨' },
  { id: 'PULSE', label: 'Pulse', glyph: '_⊓_' },
  { id: 'NOISE', label: 'Noise', glyph: '∿∿' },
  { id: 'SAWTOOTH', label: 'Saw', glyph: '⟋|' },
];

function formatFreqDds(hz: number): { val: string; unit: string } {
  if (hz >= 1e6) return { val: (hz / 1e6).toFixed(6), unit: 'MHz' };
  if (hz >= 1e3) return { val: (hz / 1e3).toFixed(4), unit: 'kHz' };
  return { val: hz.toFixed(2), unit: 'Hz' };
}

function formatHoleShort(nodeId: string | null): string {
  if (!nodeId) return 'OPEN';
  const [b, r, c] = nodeId.split(':');
  return `${b.toUpperCase()} ${r}${c}`;
}

function buildDdsWavePath(
  waveform: WaveformType,
  dutyPercent: number,
  ampVpp: number,
  dcOffsetV: number
): string {
  const w = 136;
  const h = 54;
  const midY = h / 2 - (dcOffsetV / 20) * (h * 0.34);
  const ampPx = Math.max(4, Math.min(h * 0.38, (ampVpp / 20) * (h * 0.4)));
  const pts: string[] = [];
  const steps = 84;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const phase = (t * 1.5) % 1;
    const x = 6 + t * (w - 12);
    let norm = 0;

    if (waveform === 'SINE') {
      norm = Math.sin(phase * Math.PI * 2);
    } else if (waveform === 'SQUARE') {
      norm = phase < dutyPercent / 100 ? 1 : -1;
    } else if (waveform === 'TRIANGLE') {
      norm = phase < 0.5 ? -1 + 4 * phase : 3 - 4 * phase;
    } else if (waveform === 'SAWTOOTH') {
      norm = 2 * phase - 1;
    } else if (waveform === 'PULSE') {
      const pw = Math.min(0.45, Math.max(0.06, dutyPercent / 200));
      norm = phase < pw ? 1 : -1;
    } else {
      norm = Math.sin(i * 12.9898) * 0.6 + Math.cos(i * 78.233) * 0.4;
    }

    const y = Math.max(3, Math.min(h - 3, midY - norm * ampPx));
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

interface FunctionGeneratorInstrumentProps {
  isOpen: boolean;
  onClose: () => void;
  onMove?: () => void;
  config: FunctionGeneratorConfig;
  onChange: (next: FunctionGeneratorConfig) => void;
  wireStart: string | null;
  onStartProbeWire: (jackId: 'fg:out' | 'fg:gnd') => void;
  onClearProbes: () => void;
}

export const FunctionGeneratorInstrument: React.FC<FunctionGeneratorInstrumentProps> = ({
  isOpen,
  onClose,
  onMove,
  config,
  onChange,
  wireStart,
  onStartProbeWire,
  onClearProbes,
}) => {
  const [activeParam, setActiveParam] = useState<ActiveParam>('FREQ');
  const [entryBuf, setEntryBuf] = useState<string>('');
  const [knobAngle, setKnobAngle] = useState<number>(0);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 36, y: 420 });

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const knobDragRef = useRef<{
    cx: number;
    cy: number;
    lastRad: number;
    accumDeg: number;
    rotated: boolean;
  } | null>(null);
  const latestConfigRef = useRef(config);
  const latestParamRef = useRef(activeParam);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    latestConfigRef.current = config;
    latestParamRef.current = activeParam;
    onChangeRef.current = onChange;
  }, [config, activeParam, onChange]);

  useEffect(() => {
    const stepByRef = (dir: 1 | -1) => {
      const cfg = latestConfigRef.current;
      const param = latestParamRef.current;
      setKnobAngle((a) => a + dir * 20);
      setEntryBuf('');
      if (param === 'FREQ') {
        const factor = dir > 0 ? 1.15 : 1 / 1.15;
        const next = Math.max(1, Math.min(5000000, Math.round(cfg.frequencyHz * factor)));
        onChangeRef.current({ ...cfg, frequencyHz: next });
      } else if (param === 'AMPL') {
        const next = Math.max(0.1, Math.min(20, Number((cfg.amplitudeVpp + dir * 0.2).toFixed(1))));
        onChangeRef.current({ ...cfg, amplitudeVpp: next });
      } else if (param === 'OFFSET') {
        const next = Math.max(-10, Math.min(10, Number((cfg.dcOffsetV + dir * 0.2).toFixed(1))));
        onChangeRef.current({ ...cfg, dcOffsetV: next });
      } else {
        const next = Math.max(5, Math.min(95, cfg.dutyPercent + dir * 2));
        onChangeRef.current({ ...cfg, dutyPercent: next });
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (knobDragRef.current) {
        const kd = knobDragRef.current;
        const rad = Math.atan2(e.clientY - kd.cy, e.clientX - kd.cx);
        let dRad = rad - kd.lastRad;
        if (dRad > Math.PI) dRad -= Math.PI * 2;
        if (dRad < -Math.PI) dRad += Math.PI * 2;
        kd.lastRad = rad;
        const dDeg = (dRad * 180) / Math.PI;
        kd.accumDeg += dDeg;
        if (Math.abs(dDeg) > 1) kd.rotated = true;
        while (kd.accumDeg >= 16) {
          kd.accumDeg -= 16;
          stepByRef(1);
        }
        while (kd.accumDeg <= -16) {
          kd.accumDeg += 16;
          stepByRef(-1);
        }
        return;
      }
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setPos({
        x: Math.max(8, Math.min(window.innerWidth - 490, dragRef.current.origX + dx)),
        y: Math.max(8, Math.min(window.innerHeight - 80, dragRef.current.origY + dy)),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      if (knobDragRef.current) {
        const wasRotated = knobDragRef.current.rotated;
        knobDragRef.current = null;
        if (wasRotated) return;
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

  if (!isOpen) return null;

  const update = (patch: Partial<FunctionGeneratorConfig>) =>
    onChange({ ...config, ...patch });

  const stepActiveParam = (dir: 1 | -1) => {
    setKnobAngle((a) => a + dir * 24);
    setEntryBuf('');
    if (activeParam === 'FREQ') {
      const factor = dir > 0 ? 1.25 : 0.8;
      const next = Math.max(1, Math.min(5000000, Math.round(config.frequencyHz * factor)));
      update({ frequencyHz: next });
    } else if (activeParam === 'AMPL') {
      const next = Math.max(0.1, Math.min(20, Number((config.amplitudeVpp + dir * 0.5).toFixed(1))));
      update({ amplitudeVpp: next });
    } else if (activeParam === 'OFFSET') {
      const next = Math.max(-10, Math.min(10, Number((config.dcOffsetV + dir * 0.5).toFixed(1))));
      update({ dcOffsetV: next });
    } else {
      const next = Math.max(5, Math.min(95, config.dutyPercent + dir * 5));
      update({ dutyPercent: next });
    }
  };

  const commitEntry = (buf: string) => {
    const val = Number(buf);
    if (!Number.isFinite(val)) {
      setEntryBuf('');
      return;
    }
    if (activeParam === 'FREQ') {
      update({ frequencyHz: Math.max(0.1, Math.min(5000000, val)) });
    } else if (activeParam === 'AMPL') {
      update({ amplitudeVpp: Math.max(0.1, Math.min(20, val)) });
    } else if (activeParam === 'OFFSET') {
      update({ dcOffsetV: Math.max(-10, Math.min(10, val)) });
    } else {
      update({ dutyPercent: Math.max(5, Math.min(95, Math.round(val))) });
    }
    setEntryBuf('');
  };

  const handleKeyPress = (key: string) => {
    if (key === '+/-') {
      if (entryBuf) {
        setEntryBuf((b) => (b.startsWith('-') ? b.slice(1) : `-${b}`));
      } else if (activeParam === 'OFFSET') {
        update({ dcOffsetV: -config.dcOffsetV });
      }
      return;
    }
    if (key === '.') {
      if (!entryBuf.includes('.')) {
        setEntryBuf((b) => (b ? `${b}.` : '0.'));
      }
      return;
    }
    setEntryBuf((b) => (b.length < 9 ? `${b}${key}` : b));
  };

  const freqFmt = formatFreqDds(config.frequencyHz);
  const wavePath = buildDdsWavePath(
    config.waveform,
    config.dutyPercent,
    config.amplitudeVpp,
    config.dcOffsetV
  );
  const activeWfLabel =
    WAVEFORMS.find((w) => w.id === config.waveform)?.label ?? 'Sine';

  return (
    <div
      className="dds-standalone"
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
      title="Drag Function Generator chassis to move"
    >
      {/* 4 Rugged Dark-Grey Corner Bumpers */}
      <span className="dds-bumper tl" />
      <span className="dds-bumper tr" />
      <span className="dds-bumper bl" />
      <span className="dds-bumper br" />

      <div className="dds-chassis">
        {/* Top Model Nameplate */}
        <div className="dds-top-bar">
          <div className="dds-brand-group">
            <span className="dds-brand">UIT BENCH</span>
            <span className="dds-model">DDS-1005</span>
          </div>
          <span className="dds-subtitle">FUNCTION / ARB GENERATOR</span>
          <button
            type="button"
            className="dds-close-btn"
            onClick={onClose}
            title="Close Function Generator"
            aria-label="Close Function Generator"
          >
            ✕
          </button>
        </div>

        {/* Main Horizontal Split: Left LCD + Softkeys | Right Keypad + Knob + BNCs */}
        <div className="dds-main-grid">
          {/* LEFT: TFT LCD + F1..F5 Softkeys + Bottom Waveform Strip */}
          <div className="dds-left-col">
            <div className="dds-display-row">
              <div className="dds-tft">
                <div className="dds-tft-header">
                  <span className="dds-ch-badge">
                    <small>CH</small>1
                  </span>
                  <div className="dds-freq-block">
                    <span className="dds-freq-lbl">
                      {entryBuf
                        ? `ENTER ${activeParam}`
                        : `Frequency`}
                    </span>
                    <span className="dds-freq-val">
                      {entryBuf ? entryBuf : `${freqFmt.val}${freqFmt.unit}`}
                    </span>
                  </div>
                </div>

                <div className="dds-tft-mid">
                  <div className="dds-tft-scope">
                    <div className="dds-scope-meta">
                      <span>Load:{config.load50Ohm ? '50Ω' : 'High Z'}</span>
                      <span>Duty: {config.dutyPercent.toFixed(1)}%</span>
                    </div>
                    <svg className="dds-scope-svg" viewBox="0 0 136 54">
                      <line x1="0" y1="27" x2="136" y2="27" stroke="#334155" strokeDasharray="2 2" />
                      <line x1="68" y1="0" x2="68" y2="54" stroke="#334155" strokeDasharray="2 2" />
                      <path
                        d={wavePath}
                        fill="none"
                        stroke={config.outputOn ? '#f97316' : '#64748b'}
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>

                  {/* Right-Side Softkey Menu Inside TFT */}
                  <div className="dds-soft-menu">
                    <span className="dds-soft-item yellow">{activeWfLabel}</span>
                    <span className={`dds-soft-item ${activeParam === 'FREQ' ? 'cyan' : ''}`}>
                      Freq
                    </span>
                    <span className={`dds-soft-item ${activeParam === 'AMPL' ? 'cyan' : ''}`}>
                      Ampl
                    </span>
                    <span className={`dds-soft-item ${activeParam === 'OFFSET' ? 'cyan' : ''}`}>
                      Offset
                    </span>
                    <span className={`dds-soft-item ${activeParam === 'DUTY' ? 'cyan' : ''}`}>
                      DtyCyc
                    </span>
                  </div>
                </div>

                <div className="dds-tft-bot">
                  <div className={`dds-bot-cell ${activeParam === 'AMPL' ? 'sel' : ''}`}>
                    <span className="dds-bot-lbl">Amplitude</span>
                    <span className="dds-bot-val">{config.amplitudeVpp.toFixed(3)}Vpp</span>
                  </div>
                  <div className={`dds-bot-cell ${activeParam === 'OFFSET' ? 'sel' : ''}`}>
                    <span className="dds-bot-lbl">Offset</span>
                    <span className="dds-bot-val">
                      {config.dcOffsetV >= 0 ? '' : '−'}
                      {Math.abs(config.dcOffsetV).toFixed(3)}V
                    </span>
                  </div>
                </div>
              </div>

              {/* F1 - F5 Physical Softkeys */}
              <div className="dds-fkeys-col">
                <button
                  type="button"
                  className="dds-fkey"
                  onClick={() => {
                    const idx = WAVEFORMS.findIndex((w) => w.id === config.waveform);
                    update({ waveform: WAVEFORMS[(idx + 1) % WAVEFORMS.length].id });
                  }}
                  title="F1: Cycle Waveform"
                >
                  F1
                </button>
                <button
                  type="button"
                  className={`dds-fkey ${activeParam === 'FREQ' ? 'active' : ''}`}
                  onClick={() =>
                    entryBuf ? commitEntry(entryBuf) : setActiveParam('FREQ')
                  }
                  title="F2: Select / Apply Frequency (Hz)"
                >
                  F2
                </button>
                <button
                  type="button"
                  className={`dds-fkey ${activeParam === 'AMPL' ? 'active' : ''}`}
                  onClick={() =>
                    entryBuf ? commitEntry(entryBuf) : setActiveParam('AMPL')
                  }
                  title="F3: Select / Apply Amplitude (Vpp)"
                >
                  F3
                </button>
                <button
                  type="button"
                  className={`dds-fkey ${activeParam === 'OFFSET' ? 'active' : ''}`}
                  onClick={() =>
                    entryBuf ? commitEntry(entryBuf) : setActiveParam('OFFSET')
                  }
                  title="F4: Select / Apply DC Offset (V)"
                >
                  F4
                </button>
                <button
                  type="button"
                  className={`dds-fkey ${activeParam === 'DUTY' ? 'active' : ''}`}
                  onClick={() =>
                    entryBuf ? commitEntry(entryBuf) : setActiveParam('DUTY')
                  }
                  title="F5: Select / Apply Duty Cycle (%)"
                >
                  F5
                </button>
              </div>
            </div>

            {/* Bottom Waveform Strip */}
            <div className="dds-wave-strip">
              <button
                type="button"
                className={`dds-pwr-pill ${config.outputOn ? 'on' : ''}`}
                onClick={() => update({ outputOn: !config.outputOn })}
                title="Main Output Enable"
              >
                ⏻
              </button>
              {WAVEFORMS.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  className={`dds-wave-pill ${config.waveform === wf.id ? 'active' : ''}`}
                  onClick={() => update({ waveform: wf.id })}
                  title={wf.label}
                >
                  {wf.glyph}
                </button>
              ))}
            </div>
          </div>

          {/* RIGHT: Numeric Keypad + Rotary Knob + Teal BNC Bay */}
          <div className="dds-right-col">
            <div className="dds-upper-controls">
              {/* 3x4 Numeric Keypad */}
              <div className="dds-keypad">
                {['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.', '+/-'].map(
                  (k) => (
                    <button
                      key={k}
                      type="button"
                      className="dds-key"
                      onClick={() => handleKeyPress(k)}
                    >
                      {k}
                    </button>
                  )
                )}
              </div>

              {/* Rotary Encoder Knob + Arrows + Utility Keys */}
              <div className="dds-knob-col">
                <button
                  type="button"
                  className="dds-encoder-knob"
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const r = e.currentTarget.getBoundingClientRect();
                    const cx = r.left + r.width / 2;
                    const cy = r.top + r.height / 2;
                    knobDragRef.current = {
                      cx,
                      cy,
                      lastRad: Math.atan2(e.clientY - cy, e.clientX - cx),
                      accumDeg: 0,
                      rotated: false,
                    };
                  }}
                  onWheel={(e) => {
                    e.preventDefault();
                    stepActiveParam(e.deltaY < 0 ? 1 : -1);
                  }}
                  onClick={() => stepActiveParam(1)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    stepActiveParam(-1);
                  }}
                  title="Drag circularly or scroll wheel to rotate • Click to step"
                >
                  <span
                    className="dds-encoder-cap"
                    style={{ transform: `rotate(${knobAngle}deg)` }}
                  >
                    <span className="dds-encoder-dimple" />
                  </span>
                </button>
                <div className="dds-arrow-pair">
                  <button
                    type="button"
                    className="dds-arrow-btn"
                    onClick={() => stepActiveParam(-1)}
                    title="Decrease active parameter"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className="dds-arrow-btn"
                    onClick={() => stepActiveParam(1)}
                    title="Increase active parameter"
                  >
                    ▶
                  </button>
                </div>
              </div>

              <div className="dds-util-col">
                <button
                  type="button"
                  className="dds-util-btn"
                  onClick={() => commitEntry(entryBuf)}
                  disabled={!entryBuf}
                  title="Apply typed value"
                >
                  Enter
                </button>
                <button
                  type="button"
                  className={`dds-util-btn ${config.load50Ohm ? 'active' : ''}`}
                  onClick={() => update({ load50Ohm: !config.load50Ohm })}
                  title="Toggle 50Ω / High-Z load"
                >
                  {config.load50Ohm ? '50 Ω' : 'Hi-Z'}
                </button>
                <button
                  type="button"
                  className="dds-util-btn"
                  onClick={() => setEntryBuf('')}
                  title="Clear numeric entry"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Lower Teal-Sage BNC Output Panel */}
            <div className="dds-bnc-bay">
              <div className="dds-mod-col">
                <button
                  type="button"
                  className={`dds-mod-btn ${config.sweepOn ? 'active' : ''}`}
                  onClick={() => update({ sweepOn: !config.sweepOn })}
                >
                  Sweep
                </button>
                <button
                  type="button"
                  className={`dds-mod-btn ${config.outputOn ? 'out-on' : ''}`}
                  onClick={() => update({ outputOn: !config.outputOn })}
                >
                  {config.outputOn ? 'Out: ON' : 'Out: OFF'}
                </button>
                {(config.outHole || config.gndHole) && (
                  <button
                    type="button"
                    className="dds-mod-btn"
                    onClick={onClearProbes}
                    title="Detach FG leads"
                  >
                    Detach
                  </button>
                )}
              </div>

              {/* GND / Trigger BNC + Output BNC */}
              <div className="dds-bnc-pair">
                <button
                  type="button"
                  data-node-id="fg:gnd"
                  className={`dds-bnc-btn ${wireStart === 'fg:gnd' ? 'armed' : ''}`}
                  onClick={() => onStartProbeWire('fg:gnd')}
                  title={`FG GND (−): ${formatHoleShort(config.gndHole)} • Click then click breadboard hole`}
                >
                  <span className="dds-bnc-tag">GND (−)</span>
                  <span className="dds-bnc-outer" data-probe-plug="fg:gnd">
                    <span className="dds-bnc-ring">
                      <span className="dds-bnc-pin" />
                    </span>
                  </span>
                  <span className="dds-bnc-hole">{formatHoleShort(config.gndHole)}</span>
                </button>

                <button
                  type="button"
                  data-node-id="fg:out"
                  className={`dds-bnc-btn ${wireStart === 'fg:out' ? 'armed' : ''} ${config.outputOn ? 'live' : ''}`}
                  onClick={() => onStartProbeWire('fg:out')}
                  title={`FG Output (+): ${formatHoleShort(config.outHole)} • Click then click breadboard hole`}
                >
                  <span className="dds-bnc-tag out">Output</span>
                  <span className="dds-bnc-outer" data-probe-plug="fg:out">
                    <span className="dds-bnc-ring">
                      <span className="dds-bnc-pin" />
                    </span>
                  </span>
                  <span className="dds-bnc-hole">{formatHoleShort(config.outHole)}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
