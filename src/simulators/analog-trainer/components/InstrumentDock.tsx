import React from 'react';
import type { ScopeConfig } from '../engine/oscilloscopeEngine';
import type { FunctionGeneratorConfig } from './FunctionGeneratorInstrument';
import type { PowerSupplyConfig } from './PowerSupplyInstrument';

interface InstrumentDockProps {
  side: 'left' | 'right';
  bankTag: string;
  prefix: '' | '2';
  wireStart: string | null;
  onStartJackWire: (jackId: string) => void;
  psuOpen: boolean;
  onTogglePsu: () => void;
  psuConfig: PowerSupplyConfig;
  onClearPsu: () => void;
  dmmOpen: boolean;
  onToggleDmm: () => void;
  redProbe: string | null;
  comProbe: string | null;
  onClearDmm: () => void;
  fgOpen: boolean;
  onToggleFg: () => void;
  fgConfig: FunctionGeneratorConfig;
  onClearFg: () => void;
  oscOpen: boolean;
  onToggleOsc: () => void;
  scopeConfig: ScopeConfig;
  onClearOsc: () => void;
}

export const InstrumentDock: React.FC<InstrumentDockProps> = ({
  side,
  bankTag,
  prefix,
  wireStart,
  onStartJackWire,
  psuOpen,
  onTogglePsu,
  psuConfig,
  onClearPsu,
  dmmOpen,
  onToggleDmm,
  redProbe,
  comProbe,
  onClearDmm,
  fgOpen,
  onToggleFg,
  fgConfig,
  onClearFg,
  oscOpen,
  onToggleOsc,
  scopeConfig,
  onClearOsc,
}) => {
  const psuPrefix = `psu${prefix}`;
  const dmmPrefix = `dmm${prefix}`;
  const fgPrefix = `fg${prefix}`;
  const oscPrefix = `osc${prefix}`;

  return (
    <aside
      className={`analog-instruments-dock ${side}`}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="analog-dock-title">{bankTag}</span>

      {/* DC Power Supply Card */}
      <div className="dock-inst-card">
        <div className="dock-inst-left">
          <button
            type="button"
            className={`analog-dock-sq-btn ${psuOpen ? 'active' : ''}`}
            onClick={onTogglePsu}
            title={`Toggle DC Power Supply ${prefix || '1'} (SPS-3010CII)`}
          >
            <span className={`analog-dock-led ${psuOpen ? 'on' : ''}`} />
            <strong>PSU{prefix ? ` ${prefix}` : ''}</strong>
          </button>
          <button
            type="button"
            className="dock-clr-btn"
            disabled={
              !psuConfig.ch1PosHole &&
              !psuConfig.ch1NegHole &&
              !psuConfig.ch2PosHole &&
              !psuConfig.ch2NegHole
            }
            onClick={onClearPsu}
            title="Detach DC Power Supply leads"
          >
            CLR
          </button>
        </div>
        <div className="dock-jacks-col">
          {[
            { id: `${psuPrefix}:ch1_pos`, hole: psuConfig.ch1PosHole, cls: 'red', lbl: '1+' },
            { id: `${psuPrefix}:ch1_neg`, hole: psuConfig.ch1NegHole, cls: 'black', lbl: '1−' },
            { id: `${psuPrefix}:ch2_pos`, hole: psuConfig.ch2PosHole, cls: 'orange', lbl: '2+' },
            { id: `${psuPrefix}:ch2_neg`, hole: psuConfig.ch2NegHole, cls: 'slate', lbl: '2−' },
          ].map((j) => (
            <button
              key={j.id}
              type="button"
              data-node-id={j.id}
              className={`dock-jack-btn ${wireStart === j.id ? 'armed' : ''}`}
              onClick={() => onStartJackWire(j.id)}
              title={`${j.lbl}: ${j.hole ?? 'OPEN'}`}
            >
              <span className={`dock-jack-cap ${j.cls}`} data-probe-plug={j.id} />
              <span className="dock-jack-lbl">{j.lbl}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Multimeter Card */}
      <div className="dock-inst-card">
        <div className="dock-inst-left">
          <button
            type="button"
            className={`analog-dock-sq-btn ${dmmOpen ? 'active' : ''}`}
            onClick={onToggleDmm}
            title={`Toggle Digital Multimeter ${prefix || '1'} (DMM-350)`}
          >
            <span className={`analog-dock-led ${dmmOpen ? 'on' : ''}`} />
            <strong>DMM{prefix ? ` ${prefix}` : ''}</strong>
          </button>
          <button
            type="button"
            className="dock-clr-btn"
            disabled={!redProbe && !comProbe}
            onClick={onClearDmm}
            title="Detach Multimeter probes"
          >
            CLR
          </button>
        </div>
        <div className="dock-jacks-col">
          {[
            { id: `${dmmPrefix}:red`, hole: redProbe, cls: 'red', lbl: 'VΩ' },
            { id: `${dmmPrefix}:com`, hole: comProbe, cls: 'black', lbl: 'COM' },
          ].map((j) => (
            <button
              key={j.id}
              type="button"
              data-node-id={j.id}
              className={`dock-jack-btn ${wireStart === j.id ? 'armed' : ''}`}
              onClick={() => onStartJackWire(j.id)}
              title={`${j.lbl}: ${j.hole ?? 'OPEN'}`}
            >
              <span className={`dock-jack-cap ${j.cls}`} data-probe-plug={j.id} />
              <span className="dock-jack-lbl">{j.lbl}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Function Generator Card */}
      <div className="dock-inst-card">
        <div className="dock-inst-left">
          <button
            type="button"
            className={`analog-dock-sq-btn ${fgOpen ? 'active' : ''}`}
            onClick={onToggleFg}
            title={`Toggle Function Generator ${prefix || '1'} (DDS-1005)`}
          >
            <span className={`analog-dock-led ${fgOpen ? 'on' : ''}`} />
            <strong>FG{prefix ? ` ${prefix}` : ''}</strong>
          </button>
          <button
            type="button"
            className="dock-clr-btn"
            disabled={!fgConfig.outHole && !fgConfig.gndHole}
            onClick={onClearFg}
            title="Detach Function Generator leads"
          >
            CLR
          </button>
        </div>
        <div className="dock-jacks-col">
          {[
            { id: `${fgPrefix}:out`, hole: fgConfig.outHole, cls: 'amber', lbl: 'OUT' },
            { id: `${fgPrefix}:gnd`, hole: fgConfig.gndHole, cls: 'slate', lbl: 'GND' },
          ].map((j) => (
            <button
              key={j.id}
              type="button"
              data-node-id={j.id}
              className={`dock-jack-btn ${wireStart === j.id ? 'armed' : ''}`}
              onClick={() => onStartJackWire(j.id)}
              title={`${j.lbl}: ${j.hole ?? 'OPEN'}`}
            >
              <span className={`dock-jack-cap ${j.cls}`} data-probe-plug={j.id} />
              <span className="dock-jack-lbl">{j.lbl}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Oscilloscope Card */}
      <div className="dock-inst-card">
        <div className="dock-inst-left">
          <button
            type="button"
            className={`analog-dock-sq-btn ${oscOpen ? 'active' : ''}`}
            onClick={onToggleOsc}
            title={`Toggle Digital Oscilloscope ${prefix || '1'} (DSO-2100)`}
          >
            <span className={`analog-dock-led ${oscOpen ? 'on' : ''}`} />
            <strong>DSO{prefix ? ` ${prefix}` : ''}</strong>
          </button>
          <button
            type="button"
            className="dock-clr-btn"
            disabled={
              !scopeConfig.ch1.probeHole &&
              !scopeConfig.ch1.gndHole &&
              !scopeConfig.ch2.probeHole &&
              !scopeConfig.ch2.gndHole
            }
            onClick={onClearOsc}
            title="Detach Oscilloscope probes"
          >
            CLR
          </button>
        </div>
        <div className="dock-jacks-col">
          {[
            { id: `${oscPrefix}:ch1`, hole: scopeConfig.ch1.probeHole, cls: 'yellow', lbl: '1+' },
            { id: `${oscPrefix}:ch1_gnd`, hole: scopeConfig.ch1.gndHole ?? null, cls: 'slate', lbl: '1−' },
            { id: `${oscPrefix}:ch2`, hole: scopeConfig.ch2.probeHole, cls: 'cyan', lbl: '2+' },
            { id: `${oscPrefix}:ch2_gnd`, hole: scopeConfig.ch2.gndHole ?? null, cls: 'slate', lbl: '2−' },
          ].map((j) => (
            <button
              key={j.id}
              type="button"
              data-node-id={j.id}
              className={`dock-jack-btn ${wireStart === j.id ? 'armed' : ''}`}
              onClick={() => onStartJackWire(j.id)}
              title={`${j.lbl}: ${j.hole ?? 'OPEN'}`}
            >
              <span className={`dock-jack-cap ${j.cls}`} data-probe-plug={j.id} />
              <span className="dock-jack-lbl">{j.lbl}</span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};
