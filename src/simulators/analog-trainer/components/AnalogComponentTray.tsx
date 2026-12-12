import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Tooltip } from '@fluentui/react-components';
import { ANALOG_COMPONENTS } from '../data/components';
import type { AnalogComponentDef, AnalogComponentKind } from '../types/analog';

export type AnalogTrayFilter = 'ALL' | AnalogComponentKind;

const FILTER_ORDER: AnalogTrayFilter[] = [
  'ALL',
  'RESISTOR',
  'CAPACITOR',
  'DIODE',
  'TRANSISTOR',
  'BATTERY',
  'LED',
  'TRANSFORMER',
];

const FILTER_LABELS: Record<AnalogTrayFilter, string> = {
  ALL: 'ALL PARTS',
  RESISTOR: 'RESISTORS',
  CAPACITOR: 'CAPACITORS',
  DIODE: 'DIODES',
  TRANSISTOR: 'TRANSISTORS',
  BATTERY: 'BATTERIES',
  LED: 'LEDS',
  TRANSFORMER: 'XFMR',
};

function MiniComponentGlyph({ def }: { def: AnalogComponentDef }) {
  if (def.kind === 'RESISTOR') {
    const bands = def.bands ?? ['#78350f', '#0f172a', '#dc2626', '#eab308'];
    return (
      <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden="true">
        <line x1="1" y1="5" x2="33" y2="5" stroke="#94a3b8" strokeWidth="1.5" />
        <rect x="7" y="1.5" width="20" height="7" rx="2.5" fill="#e7d3ad" />
        <rect x="10" y="1.5" width="2" height="7" fill={bands[0]} />
        <rect x="14" y="1.5" width="2" height="7" fill={bands[1]} />
        <rect x="18" y="1.5" width="2" height="7" fill={bands[2]} />
        <rect x="23" y="1.5" width="1.8" height="7" fill={bands[3]} />
      </svg>
    );
  }
  if (def.kind === 'CAPACITOR') {
    const isElec = def.variant === 'Electrolytic';
    return (
      <svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true">
        <line x1="2" y1="10" x2="14" y2="6" stroke="#94a3b8" strokeWidth="1.4" />
        <line x1="32" y1="10" x2="20" y2="6" stroke="#94a3b8" strokeWidth="1.4" />
        {isElec ? (
          <>
            <rect x="11" y="1" width="12" height="9" rx="2" fill="#2563eb" />
            <rect x="20" y="1" width="3" height="9" rx="1" fill="#93c5fd" />
          </>
        ) : (
          <ellipse cx="17" cy="5.5" rx="6" ry="4.5" fill="#d97706" />
        )}
      </svg>
    );
  }
  if (def.kind === 'DIODE') {
    const isZener = def.variant === 'Zener';
    const isSignal = def.variant === 'Signal';
    const fill = isZener ? '#ea580c' : isSignal ? '#f59e0b' : '#334155';
    const band = isZener || isSignal ? '#0f172a' : '#cbd5e1';
    return (
      <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden="true">
        <line x1="1" y1="5" x2="33" y2="5" stroke="#94a3b8" strokeWidth="1.5" />
        <rect x="8" y="1.5" width="18" height="7" rx="1.5" fill={fill} />
        <rect x="21" y="1.5" width="2.5" height="7" fill={band} />
      </svg>
    );
  }
  if (def.kind === 'BATTERY') {
    return (
      <svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true">
        <line x1="2" y1="6" x2="32" y2="6" stroke="#94a3b8" strokeWidth="1.5" />
        <rect x="7" y="2" width="14" height="8" rx="1.5" fill="#18181b" stroke="#64748b" strokeWidth="0.6" />
        <rect x="21" y="2" width="6" height="8" rx="1" fill="#d97706" />
        <rect x="22" y="2" width="2" height="8" fill="#ef4444" />
      </svg>
    );
  }
  if (def.kind === 'LED') {
    const col = def.ledColor ?? '#ef4444';
    return (
      <svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true">
        <line x1="12" y1="11" x2="14" y2="7" stroke="#94a3b8" strokeWidth="1.4" />
        <line x1="22" y1="11" x2="20" y2="7" stroke="#94a3b8" strokeWidth="1.4" />
        <rect x="11" y="6" width="12" height="2" rx="0.8" fill={col} opacity="0.85" />
        <path d="M 12 6 A 5 5 0 0 1 22 6 Z" fill={col} />
      </svg>
    );
  }
  if (def.kind === 'TRANSFORMER') {
    return (
      <svg width="34" height="14" viewBox="0 0 34 14" aria-hidden="true">
        <rect x="6" y="1" width="22" height="12" rx="2" fill="#334155" stroke="#94a3b8" strokeWidth="0.8" />
        <path d="M12 3 Q14 5 12 7 Q14 9 12 11" fill="none" stroke="#f59e0b" strokeWidth="1.4" />
        <path d="M22 3 Q20 5 22 7 Q20 9 22 11" fill="none" stroke="#f59e0b" strokeWidth="1.4" />
        <line x1="16.2" y1="2.5" x2="16.2" y2="11.5" stroke="#cbd5e1" strokeWidth="1" />
        <line x1="18" y1="2.5" x2="18" y2="11.5" stroke="#cbd5e1" strokeWidth="1" />
      </svg>
    );
  }
  return (
    <svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true">
      <line x1="12" y1="11" x2="15" y2="6" stroke="#94a3b8" strokeWidth="1.4" />
      <line x1="17" y1="11" x2="17" y2="6" stroke="#94a3b8" strokeWidth="1.4" />
      <line x1="22" y1="11" x2="19" y2="6" stroke="#94a3b8" strokeWidth="1.4" />
      <path d="M 11 6 L 23 6 A 6 5 0 0 0 11 6 Z" fill="#334155" stroke="#94a3b8" strokeWidth="0.6" />
    </svg>
  );
}

const DraggableAnalogChip: React.FC<{
  def: AnalogComponentDef;
  isSelected: boolean;
  onClick: () => void;
}> = ({ def, isSelected, onClick }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `analog-dock-${def.id}`,
    data: { defId: def.id },
  });

  return (
    <Tooltip
      content={`${def.name} (${def.variant}) — ${def.description}. Drag onto breadboard or click to place.`}
      relationship="description"
      positioning="above"
    >
      <div className="analog-chip-wrap">
        <button
          ref={setNodeRef}
          type="button"
          className={`analog-chip ${isSelected ? 'selected' : ''} ${isDragging ? 'dragging' : ''}`}
          onClick={onClick}
          {...listeners}
          {...attributes}
        >
          <MiniComponentGlyph def={def} />
          <span className="analog-chip-name">{def.shortLabel}</span>
          <span className="analog-chip-sub">{def.subLabel}</span>
        </button>
      </div>
    </Tooltip>
  );
};

interface AnalogComponentTrayProps {
  filter: AnalogTrayFilter;
  onCycleFilter: () => void;
  placingDefId: string | null;
  onSelectForPlace: (defId: string) => void;
}

export const AnalogComponentTray: React.FC<AnalogComponentTrayProps> = ({
  filter,
  onCycleFilter,
  placingDefId,
  onSelectForPlace,
}) => {
  const idx = FILTER_ORDER.indexOf(filter);
  const knobAngle = -55 + idx * (110 / (FILTER_ORDER.length - 1));

  const visible =
    filter === 'ALL'
      ? ANALOG_COMPONENTS
      : ANALOG_COMPONENTS.filter((c) => c.kind === filter);

  return (
    <div className="analog-tray" onClick={(e) => e.stopPropagation()}>
      <div className="analog-knob-bay">
        <Tooltip
          content="Click knob to filter component family (All / Resistors / Capacitors / Diodes / Transistors)"
          relationship="description"
          positioning="above"
        >
          <button
            type="button"
            className="rotary-knob-outer"
            onClick={onCycleFilter}
            aria-label={`Component filter knob: ${FILTER_LABELS[filter]}`}
          >
            <span
              className="rotary-knob-dial"
              style={{ transform: `rotate(${knobAngle}deg)` }}
            >
              <span className="rotary-knob-tick" />
            </span>
          </button>
        </Tooltip>

        <div className="analog-bank-meta">
          <span className="analog-bank-name">{FILTER_LABELS[filter]}</span>
          <span className="analog-bank-hint">TURN TO FILTER</span>
        </div>
      </div>

      <div className="analog-chips-row">
        {visible.map((def) => (
          <DraggableAnalogChip
            key={def.id}
            def={def}
            isSelected={placingDefId === def.id}
            onClick={() => onSelectForPlace(def.id)}
          />
        ))}
      </div>
    </div>
  );
};
