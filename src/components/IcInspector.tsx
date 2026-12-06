import React from 'react';
import { Badge, Button, Card, Text, Tooltip } from '@fluentui/react-components';
import {
  ChevronLeft16Regular,
  ChevronRight16Regular,
  Delete16Regular,
  Dismiss16Regular,
  Flash16Filled,
} from '@fluentui/react-icons';
import { IC_MAP } from '../data/ics';
import { BREADBOARD_COLS, getIcPinHoleId } from '../engine/simulator';
import type { PlacedIc, SignalLevel, SimulationResult } from '../types/trainer';

interface IcInspectorProps {
  placedIc: PlacedIc;
  simulation: SimulationResult;
  powerOn: boolean;
  onAutoWirePower: (ic: PlacedIc) => void;
  onMoveIc: (id: string, newCol: number) => void;
  onRemoveIc: (id: string) => void;
  onClose: () => void;
}

function signalBadgeClass(level: SignalLevel): string {
  switch (level) {
    case 'HIGH':
      return 'sig-high';
    case 'LOW':
      return 'sig-low';
    case 'CONFLICT':
      return 'sig-conflict';
    default:
      return 'sig-float';
  }
}

function signalShort(level: SignalLevel): string {
  switch (level) {
    case 'HIGH':
      return '1';
    case 'LOW':
      return '0';
    case 'CONFLICT':
      return 'X';
    default:
      return 'Z';
  }
}

export const IcInspector: React.FC<IcInspectorProps> = ({
  placedIc,
  simulation,
  powerOn,
  onAutoWirePower,
  onMoveIc,
  onRemoveIc,
  onClose,
}) => {
  const def = IC_MAP[placedIc.icId];
  if (!def) return null;

  const half = def.pinCount / 2;
  const topPins = Array.from({ length: half }, (_, i) => def.pinCount - i);
  const botPins = Array.from({ length: half }, (_, i) => i + 1);
  const pwr = simulation.icPowerStatus[placedIc.id];
  const pinStates = simulation.icPinStates[placedIc.id] ?? {};

  const renderPinCell = (pinNum: number) => {
    const pDef = def.pins.find((p) => p.pin === pinNum);
    const level: SignalLevel = powerOn ? pinStates[pinNum] ?? 'FLOAT' : 'FLOAT';
    const hole = getIcPinHoleId(pinNum, def.pinCount, placedIc.startCol).replace('bb:', '');

    return (
      <Tooltip
        key={pinNum}
        content={`Pin ${pinNum} (${pDef?.name}) at ${hole} • ${level}`}
        relationship="description"
      >
        <div className={`insp-pin-cell dir-${pDef?.direction.toLowerCase()}`}>
          <span className="insp-pin-num">#{pinNum}</span>
          <span className="insp-pin-name">{pDef?.name}</span>
          <span className={`insp-pin-sig ${signalBadgeClass(level)}`}>
            {signalShort(level)}
          </span>
        </div>
      </Tooltip>
    );
  };

  return (
    <Card className="ic-inspector-card" appearance="filled-alternative">
      <div className="insp-header">
        <div className="insp-title-row">
          <Badge size="large" appearance="tint" color="informative">
            {def.name}
          </Badge>
          <Text weight="semibold" size={300}>
            {def.title}
          </Text>
          <Badge size="small" appearance="outline" color="subtle">
            Cols {placedIc.startCol}–{placedIc.startCol + half - 1}
          </Badge>
          {powerOn ? (
            pwr?.powered ? (
              <Badge size="small" appearance="tint" color="success">
                POWERED (+5V &amp; GND OK)
              </Badge>
            ) : (
              <Badge size="small" appearance="tint" color="warning">
                UNPOWERED (
                {!pwr?.vccOk && !pwr?.gndOk
                  ? 'Missing VCC & GND'
                  : !pwr?.vccOk
                    ? 'Missing +5V VCC'
                    : 'Missing GND'}
                )
              </Badge>
            )
          ) : (
            <Badge size="small" appearance="tint" color="subtle">
              KIT POWER OFF
            </Badge>
          )}
        </div>

        <div className="insp-actions">
          <Button
            size="small"
            appearance="secondary"
            icon={<ChevronLeft16Regular />}
            disabled={placedIc.startCol <= 1}
            onClick={() => onMoveIc(placedIc.id, placedIc.startCol - 1)}
            title="Nudge IC left 1 column"
          />
          <Button
            size="small"
            appearance="secondary"
            icon={<ChevronRight16Regular />}
            disabled={placedIc.startCol + half > BREADBOARD_COLS}
            onClick={() => onMoveIc(placedIc.id, placedIc.startCol + 1)}
            title="Nudge IC right 1 column"
          />
          <Button
            size="small"
            appearance="primary"
            icon={<Flash16Filled />}
            onClick={() => onAutoWirePower(placedIc)}
          >
            Wire VCC &amp; GND
          </Button>
          <Button
            size="small"
            appearance="secondary"
            icon={<Delete16Regular />}
            onClick={() => onRemoveIc(placedIc.id)}
          >
            Remove
          </Button>
          <Button
            size="small"
            appearance="subtle"
            icon={<Dismiss16Regular />}
            onClick={onClose}
            aria-label="Close inspector"
          />
        </div>
      </div>

      <Text size={200} style={{ color: '#94a3b8' }}>
        {def.description}
      </Text>

      <div className="insp-dip-diagram">
        <div className="insp-pin-row">{topPins.map(renderPinCell)}</div>
        <div className="insp-dip-body">
          <span>← Notch (Pin 1 bottom-left)</span>
          <span>{def.name} • Live Pin States (1=HIGH, 0=LOW, Z=FLOAT)</span>
        </div>
        <div className="insp-pin-row">{botPins.map(renderPinCell)}</div>
      </div>
    </Card>
  );
};
