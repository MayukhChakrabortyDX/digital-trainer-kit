import React, { useEffect } from 'react';
import { getIcDefinition } from '../data/ics';
import type { CustomIcBlueprint, IcDefinition, PinDirection } from '../types/trainer';

interface IcSchematicsModalProps {
  ic: IcDefinition | null;
  blueprint?: CustomIcBlueprint | null;
  onClose: () => void;
  onSaveIc: () => void;
}

export const IcSchematicsModal: React.FC<IcSchematicsModalProps> = ({
  ic,
  blueprint,
  onClose,
  onSaveIc,
}) => {
  useEffect(() => {
    if (!ic) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ic, onClose]);

  if (!ic) return null;

  const half = ic.pinCount / 2;
  const topPins = Array.from({ length: half }, (_, i) => ic.pinCount - i);
  const botPins = Array.from({ length: half }, (_, i) => i + 1);

  const getPinMeta = (
    pinNum: number
  ): { label: string; dir: PinDirection; title?: string } => {
    if (blueprint) {
      if (pinNum === blueprint.vccPin) return { label: 'VCC', dir: 'VCC' };
      if (pinNum === blueprint.gndPin) return { label: 'GND', dir: 'GND' };
      const b = blueprint.pinBindings[pinNum];
      if (b) return { label: b.label, dir: b.direction };
      return { label: 'NC', dir: 'NC' };
    }
    const found = ic.pins.find((p) => p.pin === pinNum);
    if (!found) return { label: 'NC', dir: 'NC' };
    return { label: found.name, dir: found.direction, title: found.description };
  };

  const badgeKindFor = (dir: PinDirection): string => {
    if (dir === 'VCC') return 'vcc';
    if (dir === 'GND') return 'gnd';
    if (dir === 'INPUT') return 'in';
    if (dir === 'OUTPUT') return 'out';
    return 'nc';
  };

  const renderPin = (pinNum: number, side: 'top' | 'bot') => {
    const meta = getPinMeta(pinNum);
    const kind = badgeKindFor(meta.dir);

    const lead = (
      <div className={`ic-lead-assembly ${side}`}>
        <span className="ic-lead-tip" />
        <span className="ic-lead-shoulder" />
      </div>
    );

    const badge = (
      <span className={`ic-pin-badge ${kind}`} title={meta.title ?? meta.label}>
        {meta.label}
      </span>
    );

    return (
      <div key={pinNum} className="ic-pin-col">
        <div className={`ic-pin-btn fixed ${side}`}>
          {side === 'top' ? (
            <>
              {badge}
              {lead}
            </>
          ) : (
            <>
              {lead}
              {badge}
            </>
          )}
        </div>
      </div>
    );
  };

  const internalIcNames = blueprint
    ? Array.from(
        new Set(
          blueprint.ics.map(
            (placed) => getIcDefinition(placed.icId)?.name ?? placed.icId
          )
        )
      )
    : [];

  return (
    <div className="hw-modal-backdrop" onClick={onClose}>
      <div
        className="hw-modal-chassis hw-schematics-chassis"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="chassis-screw tl" />
        <span className="chassis-screw tr" />
        <span className="chassis-screw bl" />
        <span className="chassis-screw br" />

        <div className="hw-modal-header">
          <span className="hw-modal-tag">
            {blueprint ? blueprint.series : ic.category.toUpperCase()}
          </span>
          <span className="hw-modal-title">
            {ic.name} — IC SCHEMATICS &amp; PINOUT
          </span>
          <button
            type="button"
            className="hw-push-btn"
            onClick={onClose}
            aria-label="Close schematics"
          >
            ✕
          </button>
        </div>

        <div className="hw-modal-body">
          <div className="hw-detect-banner">
            <span>
              <strong>{ic.title}</strong>
            </span>
            <span>
              PACKAGE: <strong>DIP-{ic.pinCount}</strong>
              {blueprint ? ` • ${blueprint.integration}× INTEGRATION` : ''}
            </span>
          </div>

          <div className="hw-schematic-desc">{ic.description}</div>

          <div className="hw-dip-diagram-box">
            <div className="hw-dip-hint">
              PIN 1 AT BOTTOM-LEFT (NOTCH LEFT) • TOP-DOWN DIP PINOUT
            </div>

            <div className="hw-dip-chip-assembly">
              <div
                className="hw-dip-pins-row"
                style={{ gridTemplateColumns: `repeat(${half}, minmax(48px, 1fr))` }}
              >
                {topPins.map((p) => renderPin(p, 'top'))}
              </div>

              <div className="hw-dip-package-body">
                <span className="hw-dip-notch" />
                <span className="hw-dip-pin1-dot" title="Pin 1 (Bottom-Left)" />

                <div
                  className="hw-dip-silkscreen-nums top"
                  style={{ gridTemplateColumns: `repeat(${half}, minmax(48px, 1fr))` }}
                >
                  {topPins.map((p) => (
                    <span key={p} className="hw-dip-silk-num">
                      {p}
                    </span>
                  ))}
                </div>

                <div className="hw-dip-body-center">
                  <span className="hw-dip-part">{ic.name}</span>
                  <span className="hw-dip-pkg">DIP-{ic.pinCount}</span>
                </div>

                <div
                  className="hw-dip-silkscreen-nums bot"
                  style={{ gridTemplateColumns: `repeat(${half}, minmax(48px, 1fr))` }}
                >
                  {botPins.map((p) => (
                    <span key={p} className="hw-dip-silk-num">
                      {p}
                    </span>
                  ))}
                </div>
              </div>

              <div
                className="hw-dip-pins-row"
                style={{ gridTemplateColumns: `repeat(${half}, minmax(48px, 1fr))` }}
              >
                {botPins.map((p) => renderPin(p, 'bot'))}
              </div>
            </div>
          </div>

          {blueprint && (
            <div className="hw-schematic-internal">
              <span>
                INTERNAL CIRCUIT:{' '}
                <strong>
                  {blueprint.ics.length} IC{blueprint.ics.length === 1 ? '' : 's'}
                </strong>{' '}
                {internalIcNames.length > 0
                  ? `(${internalIcNames.join(', ')})`
                  : '(Direct Wiring)'}
              </span>
              <span>
                WIRES: <strong>{blueprint.wires.length}</strong>
              </span>
            </div>
          )}

          <div className="hw-modal-actions">
            <button type="button" className="hw-push-btn" onClick={onSaveIc}>
              SAVE IC (.JSON)
            </button>
            <button
              type="button"
              className="hw-push-btn primary"
              onClick={onClose}
            >
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
