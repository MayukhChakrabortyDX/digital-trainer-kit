import React, { useEffect, useRef, useState } from 'react';
import type { ClockMode, SignalLevel } from '../types/trainer';
import { KitSocket } from './KitSocket';
import { Led3D } from './Led3D';
import type { LedColorState } from './Led3D';

interface TopPowerBarProps {
  powerOn: boolean;
  onTogglePower: () => void;
  nodeStates: Record<string, SignalLevel>;
  wireStart: string | null;
  wireColors: { name: string; hex: string }[];
  wireColor: string;
  onChangeWireColor: (hex: string) => void;
  onOpenConvertToIc: () => void;
  onOpenAnalysis: () => void;
  onSaveCircuit: () => void;
  onLoadCircuit: () => void;
  onSaveSession: () => void;
  onLoadSession: () => void;
  onClearWires: () => void;
  onClearBoard: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export const TopPowerBar: React.FC<TopPowerBarProps> = React.memo(({
  powerOn,
  onTogglePower,
  nodeStates,
  wireStart,
  wireColors,
  wireColor,
  onChangeWireColor,
  onOpenConvertToIc,
  onOpenAnalysis,
  onSaveCircuit,
  onLoadCircuit,
  onSaveSession,
  onLoadSession,
  onClearWires,
  onClearBoard,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!actionsOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (
        actionWrapRef.current &&
        !actionWrapRef.current.contains(e.target as Node)
      ) {
        setActionsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [actionsOpen]);

  const runAction = (fn: () => void) => {
    setActionsOpen(false);
    fn();
  };
  return (
    <div className="dt-top-strip">
      {/* Power Switch Box */}
      <div className="dt-power-box">
        <div className="dt-pwr-sw-wrap">
          <button
            type="button"
            className={`dt-black-toggle ${powerOn ? 'is-one' : 'is-zero'}`}
            onClick={onTogglePower}
            aria-pressed={powerOn}
            title="Main Power Switch"
          >
            <span className="dt-toggle-nut" />
            <span className="dt-toggle-bat-vert" />
          </button>
          <span className="dt-sub-lbl">{powerOn ? 'ON' : 'OFF'}</span>
        </div>
        <div className="dt-pwr-ind">
          <div className="dt-pwr-led-slot">
            <Led3D
              state={powerOn ? 'red' : 'off'}
              size={22}
              title={powerOn ? 'Power ON' : 'Power OFF'}
            />
          </div>
          <span className="dt-sub-lbl">POWER</span>
        </div>
      </div>

      {/* +5V & GND Banana Sockets */}
      <div className="dt-supply-sockets">
        <div className="dt-supply-group">
          <div className="socket-pair-row">
            <KitSocket
              nodeId="kit:vcc:0"
              ringColor="#dc2626"
              signal={nodeStates['kit:vcc:0']}
              isWireStart={wireStart === 'kit:vcc:0'}
            />
            <KitSocket
              nodeId="kit:vcc:1"
              ringColor="#dc2626"
              signal={nodeStates['kit:vcc:1']}
              isWireStart={wireStart === 'kit:vcc:1'}
            />
          </div>
          <span className="dt-supply-lbl vcc">+5V / 1A</span>
        </div>

        <div className="dt-supply-group">
          <div className="socket-pair-row">
            <KitSocket
              nodeId="kit:gnd:0"
              ringColor="#1e293b"
              signal={nodeStates['kit:gnd:0']}
              isWireStart={wireStart === 'kit:gnd:0'}
            />
            <KitSocket
              nodeId="kit:gnd:1"
              ringColor="#1e293b"
              signal={nodeStates['kit:gnd:1']}
              isWireStart={wireStart === 'kit:gnd:1'}
            />
          </div>
          <span className="dt-supply-lbl gnd">GND</span>
        </div>
      </div>

      {/* Physical Wire Color Spool & Lab Selector */}
      <div className="dt-top-tools">
        <div className="hw-wire-spool" title="Jumper Wire Color">
          <span className="hw-ctrl-lbl">WIRE</span>
          {wireColors.map((c) => (
            <button
              key={c.hex}
              type="button"
              className={`wire-swatch ${wireColor === c.hex ? 'active' : ''}`}
              style={{ backgroundColor: c.hex }}
              onClick={() => onChangeWireColor(c.hex)}
              title={c.name}
            />
          ))}
        </div>

        <button
          type="button"
          className="hw-push-btn hw-hist-btn"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          ↶
        </button>

        <button
          type="button"
          className="hw-push-btn hw-hist-btn"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          ↷
        </button>

        <div className="hw-action-wrap" ref={actionWrapRef}>
          <button
            type="button"
            className={`hw-push-btn primary hw-action-trigger ${actionsOpen ? 'open' : ''}`}
            onClick={() => setActionsOpen((o) => !o)}
            aria-expanded={actionsOpen}
            aria-haspopup="menu"
          >
            ACTION ▾
          </button>

          {actionsOpen && (
            <div className="hw-action-menu" role="menu">
              <button
                type="button"
                className="hw-action-item accent"
                role="menuitem"
                onClick={() => runAction(onOpenConvertToIc)}
              >
                MAKE IC
              </button>
              <button
                type="button"
                className="hw-action-item accent"
                role="menuitem"
                onClick={() => runAction(onOpenAnalysis)}
              >
                ANALYSIS (A4)
              </button>
              <button
                type="button"
                className="hw-action-item"
                role="menuitem"
                onClick={() => runAction(onSaveCircuit)}
              >
                SAVE (.JSON)
              </button>
              <button
                type="button"
                className="hw-action-item"
                role="menuitem"
                onClick={() => runAction(onLoadCircuit)}
              >
                LOAD (.JSON)
              </button>

              <div className="hw-action-divider" />

              <button
                type="button"
                className="hw-action-item"
                role="menuitem"
                onClick={() => runAction(onSaveSession)}
              >
                SAVE SESSION
              </button>
              <button
                type="button"
                className="hw-action-item"
                role="menuitem"
                onClick={() => runAction(onLoadSession)}
              >
                LOAD SESSION
              </button>

              <div className="hw-action-divider" />

              <button
                type="button"
                className="hw-action-item"
                role="menuitem"
                onClick={() => runAction(onClearWires)}
              >
                CLEAR WIRES
              </button>
              <button
                type="button"
                className="hw-action-item danger"
                role="menuitem"
                onClick={() => runAction(onClearBoard)}
              >
                CLEAR BOARD
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

interface BottomClockBarProps {
  powerOn: boolean;
  clockMode: ClockMode;
  onChangeClockMode: (mode: ClockMode) => void;
  clockHigh: boolean;
  onManualPulseDown: () => void;
  onManualPulseUp: () => void;
  nodeStates: Record<string, SignalLevel>;
  wireStart: string | null;
}

const CLOCK_MODES: { value: ClockMode; label: string }[] = [
  { value: 'MANUAL', label: 'Manual' },
  { value: '1HZ', label: '1 Hz' },
  { value: '2HZ', label: '2 Hz' },
  { value: '5HZ', label: '5 Hz' },
];

export const BottomClockBar: React.FC<BottomClockBarProps> = React.memo(({
  powerOn,
  clockMode,
  onChangeClockMode,
  clockHigh,
  onManualPulseDown,
  onManualPulseUp,
  nodeStates,
  wireStart,
}) => {
  const clkLedState: LedColorState = !powerOn
    ? 'off'
    : clockHigh
      ? 'red'
      : 'green';

  return (
    <div className="dt-bottom-strip">
      <div className="dt-silkscreen-module">
        <div className="dt-mod-header">
          <span className="dt-mod-title">CLOCK GENERATOR</span>
          <span className="dt-mod-sub">TTL SQUARE WAVE</span>
        </div>
        <div className="dt-clock-row">
          <div className="hw-freq-bank" role="radiogroup" aria-label="Clock Frequency">
            {CLOCK_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                className={`hw-freq-btn ${clockMode === m.value ? 'active' : ''}`}
                onClick={() => onChangeClockMode(m.value)}
              >
                <span className="hw-freq-led" />
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <div className="dt-pulser-io">
            <Led3D
              state={clkLedState}
              size={20}
              title={!powerOn ? 'OFF' : clockHigh ? 'CLK HIGH (1)' : 'CLK LOW (0)'}
            />
            <span className="dt-trace-short" />
            <span className="dt-clk-lbl">CLK</span>
            <KitSocket
              nodeId="kit:clk:0"
              ringColor="#0284c7"
              signal={nodeStates['kit:clk:0']}
              isWireStart={wireStart === 'kit:clk:0'}
            />
          </div>
        </div>
      </div>

      <div className="dt-silkscreen-module">
        <div className="dt-mod-header">
          <span className="dt-mod-title">LOGIC PULSER</span>
          <span className="dt-mod-sub">DEBOUNCED</span>
        </div>
        <div className="dt-pulser-row">
          <button
            type="button"
            className={`hw-tactile-pulser ${clockHigh && clockMode === 'MANUAL' ? 'pressed' : ''}`}
            disabled={!powerOn || clockMode !== 'MANUAL'}
            onMouseDown={onManualPulseDown}
            onMouseUp={onManualPulseUp}
            onMouseLeave={() => {
              if (clockMode === 'MANUAL' && clockHigh) onManualPulseUp();
            }}
            onTouchStart={(e) => {
              e.preventDefault();
              onManualPulseDown();
            }}
            onTouchEnd={onManualPulseUp}
            title={
              clockMode === 'MANUAL'
                ? 'Press & hold for HIGH pulse, release for LOW'
                : 'Select Manual mode to use Mono Pulse'
            }
          >
            <span className="pulser-collar">
              <span className="pulser-cap" />
            </span>
            <span className="pulser-txt">MONO PULSE</span>
          </button>

          <span className="dt-pulse-wave">
            {clockMode === 'MANUAL' ? '⎍ HOLD = 1' : `⎍ ${clockMode}`}
          </span>
        </div>
      </div>
    </div>
  );
});
