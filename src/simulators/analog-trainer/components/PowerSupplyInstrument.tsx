import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import '../styles/powerSupply.css';

export interface PowerSupplyConfig {
  powerOn: boolean;
  outputOn: boolean;
  activeChannel: 'CH1' | 'CH2';
  trackingMode: 'INDEP' | 'SER' | 'PARA';
  ocpEnabled: boolean;
  ch1Volts: number;
  ch1CurrentLimit: number;
  ch2Volts: number;
  ch2CurrentLimit: number;
  ch1PosHole: string | null;
  ch1NegHole: string | null;
  ch2PosHole: string | null;
  ch2NegHole: string | null;
}

export type PsuJackId =
  | 'psu:ch1_pos'
  | 'psu:ch1_neg'
  | 'psu:ch2_pos'
  | 'psu:ch2_neg';

interface PowerSupplyInstrumentProps {
  isOpen: boolean;
  onClose: () => void;
  onMove?: () => void;
  config: PowerSupplyConfig;
  onChange: (next: PowerSupplyConfig) => void;
  ch1LoadAmps: number;
  ch2LoadAmps: number;
  wireStart: string | null;
  onStartProbeWire: (jackId: PsuJackId) => void;
  onClearProbes: () => void;
}

function formatHoleShort(nodeId: string | null): string {
  if (!nodeId) return 'OPEN';
  const [b, r, c] = nodeId.split(':');
  return `${b.toUpperCase()} ${r}${c}`;
}

export const PowerSupplyInstrument: React.FC<PowerSupplyInstrumentProps> = ({
  isOpen,
  onClose,
  onMove,
  config,
  onChange,
  ch1LoadAmps,
  ch2LoadAmps,
  wireStart,
  onStartProbeWire,
  onClearProbes,
}) => {
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 140, y: 120 });
  const [knobDeg, setKnobDeg] = useState<{ volt: number; curr: number }>({
    volt: 0,
    curr: 0,
  });

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const knobDragRef = useRef<{
    kind: 'volt' | 'curr';
    cx: number;
    cy: number;
    lastRad: number;
    accumDeg: number;
  } | null>(null);

  const configRef = useRef(config);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    configRef.current = config;
    onChangeRef.current = onChange;
  }, [config, onChange]);

  const stepKnob = useRef((kind: 'volt' | 'curr', dir: 1 | -1) => {
    const cfg = configRef.current;
    setKnobDeg((prev) => ({ ...prev, [kind]: prev[kind] + dir * 22 }));
    const isCh1 = cfg.activeChannel === 'CH1';

    if (kind === 'volt') {
      const currV = isCh1 ? cfg.ch1Volts : cfg.ch2Volts;
      const nextV = Math.max(0, Math.min(32, +(currV + dir * 0.5).toFixed(2)));
      if (cfg.trackingMode !== 'INDEP') {
        onChangeRef.current({ ...cfg, ch1Volts: nextV, ch2Volts: nextV });
      } else if (isCh1) {
        onChangeRef.current({ ...cfg, ch1Volts: nextV });
      } else {
        onChangeRef.current({ ...cfg, ch2Volts: nextV });
      }
    } else {
      const currA = isCh1 ? cfg.ch1CurrentLimit : cfg.ch2CurrentLimit;
      const nextA = Math.max(0.1, Math.min(10, +(currA + dir * 0.25).toFixed(2)));
      if (isCh1) {
        onChangeRef.current({ ...cfg, ch1CurrentLimit: nextA });
      } else {
        onChangeRef.current({ ...cfg, ch2CurrentLimit: nextA });
      }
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
        x: Math.max(8, Math.min(window.innerWidth - 520, dragRef.current.origX + dx)),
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

  if (!isOpen) return null;

  const update = (patch: Partial<PowerSupplyConfig>) =>
    onChange({ ...config, ...patch });

  const startKnobDrag = (kind: 'volt' | 'curr', e: React.MouseEvent<HTMLButtonElement>) => {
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

  const liveActive = config.powerOn && config.outputOn;
  const ch2InCc = liveActive && ch2LoadAmps >= config.ch2CurrentLimit - 0.01;
  const ch1InCc = liveActive && ch1LoadAmps >= config.ch1CurrentLimit - 0.01;
  const ch2DispA = liveActive ? Math.min(config.ch2CurrentLimit, ch2LoadAmps) : config.ch2CurrentLimit;
  const ch1DispA = liveActive ? Math.min(config.ch1CurrentLimit, ch1LoadAmps) : config.ch1CurrentLimit;
  const ch2Watts = liveActive ? config.ch2Volts * ch2DispA : 0;
  const ch1Watts = liveActive ? config.ch1Volts * ch1DispA : 0;

  const hasAnyProbe = Boolean(
    config.ch1PosHole || config.ch1NegHole || config.ch2PosHole || config.ch2NegHole
  );

  return (
    <div
      className="psu-standalone"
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
      title="Drag DC Power Supply chassis to move"
    >
      <div className="psu-chassis">
        <div className="dds-top-bar">
          <div className="dds-brand-group">
            <span className="dds-brand">UIT-TECH</span>
            <span className="dds-model">SPS-3010CII</span>
          </div>
          <span className="dds-subtitle">DUAL DC POWER SUPPLY • 0-32V / 10A</span>
          <button
            type="button"
            className="dds-close-btn"
            onClick={onClose}
            title="Close DC Power Supply"
            aria-label="Close DC Power Supply"
          >
            ✕
          </button>
        </div>

        {/* Upper Display + Control Panel */}
        <div className="psu-upper-grid">
          {/* Left 7-Segment LED Readout (CH2 | CH1) */}
          <div className={`psu-led-screen ${config.powerOn ? '' : 'powered-off'}`}>
            <div className="psu-led-row">
              <span className="psu-led-num">{config.ch2Volts.toFixed(2)}</span>
              <span className="psu-led-unit">V</span>
              <span className="psu-led-num">{config.ch1Volts.toFixed(2)}</span>
            </div>
            <div className="psu-led-flags">
              <span className={`psu-flag cv ${liveActive && !ch2InCc ? 'on' : ''}`}>CV</span>
              <span className={`psu-ch-lbl ${config.activeChannel === 'CH2' ? 'sel' : ''}`}>
                CH2
              </span>
              <span className={`psu-flag cv ${liveActive && !ch1InCc ? 'on' : ''}`}>CV</span>
              <span className={`psu-ch-lbl ${config.activeChannel === 'CH1' ? 'sel' : ''}`}>
                CH1
              </span>
            </div>

            <div className="psu-led-row">
              <span className="psu-led-num">{ch2DispA.toFixed(2)}</span>
              <span className="psu-led-unit">A</span>
              <span className="psu-led-num">{ch1DispA.toFixed(2)}</span>
            </div>
            <div className="psu-led-flags">
              <span className={`psu-flag ocp ${ch2InCc ? 'on' : ''}`}>CC</span>
              <span className={`psu-flag ocp ${config.ocpEnabled ? 'on' : ''}`}>OCP</span>
              <span className={`psu-flag ocp ${ch1InCc ? 'on' : ''}`}>CC</span>
              <span className={`psu-flag ocp ${config.ocpEnabled ? 'on' : ''}`}>OCP</span>
            </div>

            <div className="psu-led-row">
              <span className="psu-led-num">{ch2Watts.toFixed(1)}</span>
              <span className="psu-led-unit">W</span>
              <span className="psu-led-num">{ch1Watts.toFixed(1)}</span>
            </div>
          </div>

          {/* Right Control Panel */}
          <div className="psu-ctrl-panel">
            <div className="psu-btn-col">
              <div className="psu-btn-grid">
                <button
                  type="button"
                  className={`psu-pill-btn ${config.activeChannel === 'CH1' ? 'ch-on' : ''}`}
                  onClick={() => update({ activeChannel: 'CH1' })}
                >
                  CH1
                </button>
                <button
                  type="button"
                  className={`psu-pill-btn ${config.activeChannel === 'CH2' ? 'ch-on' : ''}`}
                  onClick={() => update({ activeChannel: 'CH2' })}
                >
                  CH2
                </button>
                <button
                  type="button"
                  className={`psu-pill-btn ${config.trackingMode === 'SER' ? 'amber-on' : ''}`}
                  onClick={() =>
                    update({
                      trackingMode: config.trackingMode === 'SER' ? 'INDEP' : 'SER',
                    })
                  }
                >
                  SER
                </button>
                <button
                  type="button"
                  className={`psu-pill-btn ${config.trackingMode === 'PARA' ? 'amber-on' : ''}`}
                  onClick={() =>
                    update({
                      trackingMode: config.trackingMode === 'PARA' ? 'INDEP' : 'PARA',
                    })
                  }
                >
                  PARA
                </button>
                <button
                  type="button"
                  className={`psu-pill-btn ${config.ocpEnabled ? 'amber-on' : ''}`}
                  onClick={() => update({ ocpEnabled: !config.ocpEnabled })}
                >
                  OCP
                </button>
                <button
                  type="button"
                  className={`psu-pill-btn output ${config.outputOn && config.powerOn ? 'out-on' : ''}`}
                  onClick={() => update({ outputOn: !config.outputOn })}
                  disabled={!config.powerOn}
                >
                  OUTPUT
                </button>
              </div>

              <div className="psu-usb-strip" title="5V 3A MAX 20W Fast Charge">
                <div className="psu-usb-a">
                  <span>USB-A</span>
                  <span className="psu-usb-slot" />
                </div>
                <div className="psu-usb-c">
                  <span>USB-C</span>
                  <span className="psu-usbc-slot" />
                </div>
              </div>
            </div>

            <div className="psu-knobs-col">
              <span className="dso-sub-lbl">VOLTAGE</span>
              <button
                type="button"
                className="dds-encoder-knob psu-knob"
                onMouseDown={(e) => startKnobDrag('volt', e)}
                onWheel={(e) => {
                  e.preventDefault();
                  stepKnob.current('volt', e.deltaY < 0 ? 1 : -1);
                }}
                onClick={() => stepKnob.current('volt', 1)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  stepKnob.current('volt', -1);
                }}
                title="Drag/scroll to adjust Voltage (±0.5V)"
              >
                <span
                  className="dds-encoder-cap"
                  style={{ transform: `rotate(${knobDeg.volt}deg)` }}
                >
                  <span className="dds-encoder-dimple" />
                </span>
              </button>

              <span className="dso-sub-lbl">CURRENT</span>
              <button
                type="button"
                className="dds-encoder-knob psu-knob"
                onMouseDown={(e) => startKnobDrag('curr', e)}
                onWheel={(e) => {
                  e.preventDefault();
                  stepKnob.current('curr', e.deltaY < 0 ? 1 : -1);
                }}
                onClick={() => stepKnob.current('curr', 1)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  stepKnob.current('curr', -1);
                }}
                title="Drag/scroll to adjust Current Limit (±0.25A)"
              >
                <span
                  className="dds-encoder-cap"
                  style={{ transform: `rotate(${knobDeg.curr}deg)` }}
                >
                  <span className="dds-encoder-dimple" />
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Power Rocker + Binding Posts */}
        <div className="psu-terminal-strip">
          <button
            type="button"
            className={`psu-rocker ${config.powerOn ? 'on' : ''}`}
            onClick={() => update({ powerOn: !config.powerOn })}
            title="Main AC Power Switch"
          >
            <span>I</span>
            <span>O</span>
          </button>

          <div className="psu-post-group">
            <span className="psu-post-hdr">CH2 (0-32V)</span>
            <div className="psu-post-pair">
              <button
                type="button"
                data-node-id="psu:ch2_neg"
                className={`psu-post-btn neg ${wireStart === 'psu:ch2_neg' ? 'armed' : ''}`}
                onClick={() => onStartProbeWire('psu:ch2_neg')}
                title={`CH2 (−): ${formatHoleShort(config.ch2NegHole)}`}
              >
                <span className="psu-post-cap black" data-probe-plug="psu:ch2_neg" />
                <span className="psu-post-hole">{formatHoleShort(config.ch2NegHole)}</span>
              </button>
              <button
                type="button"
                data-node-id="psu:ch2_pos"
                className={`psu-post-btn pos ${wireStart === 'psu:ch2_pos' ? 'armed' : ''}`}
                onClick={() => onStartProbeWire('psu:ch2_pos')}
                title={`CH2 (+): ${formatHoleShort(config.ch2PosHole)}`}
              >
                <span className="psu-post-cap red" data-probe-plug="psu:ch2_pos" />
                <span className="psu-post-hole">{formatHoleShort(config.ch2PosHole)}</span>
              </button>
            </div>
          </div>

          <div className="psu-post-group">
            <span className="psu-post-hdr">CH1 (0-32V)</span>
            <div className="psu-post-pair">
              <button
                type="button"
                data-node-id="psu:ch1_neg"
                className={`psu-post-btn neg ${wireStart === 'psu:ch1_neg' ? 'armed' : ''}`}
                onClick={() => onStartProbeWire('psu:ch1_neg')}
                title={`CH1 (−): ${formatHoleShort(config.ch1NegHole)}`}
              >
                <span className="psu-post-cap black" data-probe-plug="psu:ch1_neg" />
                <span className="psu-post-hole">{formatHoleShort(config.ch1NegHole)}</span>
              </button>
              <button
                type="button"
                data-node-id="psu:ch1_pos"
                className={`psu-post-btn pos ${wireStart === 'psu:ch1_pos' ? 'armed' : ''}`}
                onClick={() => onStartProbeWire('psu:ch1_pos')}
                title={`CH1 (+): ${formatHoleShort(config.ch1PosHole)}`}
              >
                <span className="psu-post-cap red" data-probe-plug="psu:ch1_pos" />
                <span className="psu-post-hole">{formatHoleShort(config.ch1PosHole)}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            className="dmm-clr-probes psu-detach-btn"
            onClick={onClearProbes}
            disabled={!hasAnyProbe}
            title="Detach all DC Power Supply leads"
          >
            DETACH
          </button>
        </div>
      </div>
    </div>
  );
};
