import React from 'react';
import type { SignalLevel } from '../types/trainer';
import { KitSocket } from './KitSocket';
import { Led3D } from './Led3D';
import type { LedColorState } from './Led3D';

interface InputColumnProps {
  powerOn: boolean;
  inputSwitches: boolean[];
  onToggleInput: (index: number) => void;
  nodeStates: Record<string, SignalLevel>;
  connectedSockets: Set<string>;
  wireStart: string | null;
}

export const InputColumn: React.FC<InputColumnProps> = React.memo(({
  powerOn,
  inputSwitches,
  onToggleInput,
  nodeStates,
  connectedSockets,
  wireStart,
}) => {
  return (
    <div className="dt-side-column dt-left-inputs">
      <div className="dt-col-list">
        {Array.from({ length: 14 }, (_, idx) => {
          const isOn = inputSwitches[idx] ?? false;
          const nodeId = `kit:in:${idx}`;
          const isWired = connectedSockets.has(nodeId);
          const ledState: LedColorState =
            !powerOn || !isWired ? 'off' : isOn ? 'red' : 'green';

          return (
            <div key={idx} className="dt-io-row">
              <button
                type="button"
                className={`dt-black-toggle ${isOn ? 'is-one' : 'is-zero'}`}
                onClick={() => onToggleInput(idx)}
                aria-pressed={isOn}
                title={`Input S${idx}: ${isOn ? '1 (HIGH)' : '0 (LOW)'}`}
              >
                <span className="dt-toggle-nut" />
                <span className="dt-toggle-bat-vert" />
              </button>

              <span className="dt-io-idx">{idx}</span>

              <Led3D
                state={ledState}
                size={21}
                title={`Input S${idx}: ${!powerOn ? 'OFF' : isOn ? '1 (HIGH)' : '0 (LOW)'}`}
              />

              <span className="dt-trace-line" />

              <KitSocket
                nodeId={nodeId}
                ringColor="#94a3b8"
                signal={nodeStates[nodeId]}
                isWireStart={wireStart === nodeId}
              />
            </div>
          );
        })}
      </div>
      <div className="dt-col-footer">
        LOGIC INPUT SWITCHES
        <br />
        (BOUNCELESS)
      </div>
    </div>
  );
});

interface OutputColumnProps {
  powerOn: boolean;
  ledStates: SignalLevel[];
  nodeStates: Record<string, SignalLevel>;
  wireStart: string | null;
}

export const OutputColumn: React.FC<OutputColumnProps> = React.memo(({
  powerOn,
  ledStates,
  nodeStates,
  wireStart,
}) => {
  return (
    <div className="dt-side-column dt-right-outputs">
      <div className="dt-col-list">
        {Array.from({ length: 14 }, (_, idx) => {
          const state = powerOn ? (ledStates[idx] ?? 'FLOAT') : 'FLOAT';
          const ledState: LedColorState =
            state === 'HIGH'
              ? 'red'
              : state === 'LOW'
                ? 'green'
                : state === 'CONFLICT'
                  ? 'amber'
                  : 'off';
          const nodeId = `kit:out:${idx}`;

          return (
            <div key={idx} className="dt-io-row">
              <KitSocket
                nodeId={nodeId}
                ringColor="#94a3b8"
                signal={nodeStates[nodeId]}
                isWireStart={wireStart === nodeId}
              />

              <span className="dt-trace-line" />

              <span className="dt-io-idx">{idx}</span>

              <Led3D
                state={ledState}
                size={26}
                title={`Output L${idx}: ${state}`}
              />
            </div>
          );
        })}
      </div>
      <div className="dt-col-footer">
        LED INDICATORS
        <br />
        (BUFFERED)
      </div>
    </div>
  );
});
