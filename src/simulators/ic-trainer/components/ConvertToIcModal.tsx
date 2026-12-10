import React, { useEffect, useMemo, useRef, useState } from 'react';
import { detectCircuitPorts } from '../engine/customIc';
import type {
  CustomIcBlueprint,
  CustomIcPinBinding,
  JumperWire,
  PlacedIc,
} from '../types/trainer';
import { HwSelect } from './HwSelect';

interface ConvertToIcModalProps {
  isOpen: boolean;
  onClose: () => void;
  placedIcs: PlacedIc[];
  wires: JumperWire[];
  existingSeries: string[];
  onCreateCustomIc: (blueprint: CustomIcBlueprint) => void;
}

interface EditablePort {
  sourceNodeId: string;
  direction: 'INPUT' | 'OUTPUT';
  label: string;
  pin: number;
  unitIndex: number;
}

function toShortCode(nodeId: string): string {
  if (nodeId === 'kit:clk:0') return 'CLK';
  if (nodeId.startsWith('kit:in:')) return `i${nodeId.split(':')[2]}`;
  if (nodeId.startsWith('kit:out:')) return `o${nodeId.split(':')[2]}`;
  return nodeId;
}

function getValidIntegrations(baseIo: number): number[] {
  if (baseIo <= 0) return [1];
  const valid: number[] = [];
  for (let n = 1; n * baseIo + 2 <= 16; n++) {
    if ((n * baseIo) % 2 === 0) {
      valid.push(n);
    }
  }
  return valid.length > 0 ? valid : [1];
}

function buildIntegratedPorts(
  wires: JumperWire[],
  integration: number,
  pinCount: number,
  vccPin: number,
  gndPin: number
): EditablePort[] {
  const { inputs, outputs } = detectCircuitPorts(wires);
  const basePorts = [
    ...inputs.map((x) => ({ ...x, direction: 'INPUT' as const })),
    ...outputs.map((x) => ({ ...x, direction: 'OUTPUT' as const })),
  ];

  const freePins: number[] = [];
  for (let p = 1; p <= pinCount; p++) {
    if (p !== vccPin && p !== gndPin) freePins.push(p);
  }

  const result: EditablePort[] = [];
  let cursor = 0;
  for (let u = 0; u < integration; u++) {
    for (const bp of basePorts) {
      if (cursor >= freePins.length) break;
      const code = toShortCode(bp.nodeId);
      const prefix = integration > 1 ? `${u + 1}` : '';
      result.push({
        sourceNodeId: bp.nodeId,
        direction: bp.direction,
        label: `${prefix}${code}`.slice(0, 6),
        pin: freePins[cursor++],
        unitIndex: u,
      });
    }
  }
  return result;
}

function extractInitialSeriesCode(existingSeries: string[]): string {
  const first = existingSeries[0] ?? 'C-AA-XXXX';
  const match = /^C-?([A-Z]{2})/i.exec(first);
  return match ? match[1].toUpperCase() : 'AA';
}

export const ConvertToIcModal: React.FC<ConvertToIcModalProps> = ({
  isOpen,
  onClose,
  placedIcs,
  wires,
  existingSeries,
  onCreateCustomIc,
}) => {
  const detected = useMemo(() => detectCircuitPorts(wires), [wires]);
  const baseIo = detected.inputs.length + detected.outputs.length;
  const validIntegrations = useMemo(
    () => getValidIntegrations(baseIo),
    [baseIo]
  );

  const initialIntegration = validIntegrations[0] ?? 1;
  const initialMinPins = Math.max(4, initialIntegration * baseIo + 2);
  const initialPinCount =
    initialMinPins % 2 === 0 ? initialMinPins : initialMinPins + 1;
  const initialVcc = initialPinCount;
  const initialGnd = Math.floor(initialPinCount / 2);

  const [seriesCode, setSeriesCode] = useState(() =>
    extractInitialSeriesCode(existingSeries)
  );
  const [icNumber, setIcNumber] = useState('0001');
  const [description, setDescription] = useState('Custom breadboard circuit');
  const [integration, setIntegration] = useState<number>(initialIntegration);
  const [pinCount, setPinCount] = useState<number>(initialPinCount);
  const [vccPin, setVccPin] = useState<number>(initialVcc);
  const [gndPin, setGndPin] = useState<number>(initialGnd);
  const [ports, setPorts] = useState<EditablePort[]>(() =>
    buildIntegratedPorts(
      wires,
      initialIntegration,
      initialPinCount,
      initialVcc,
      initialGnd
    )
  );
  const [error, setError] = useState<string | null>(null);
  const [openPin, setOpenPin] = useState<number | null>(null);
  const [popoverScrollHint, setPopoverScrollHint] = useState({
    top: false,
    bot: false,
  });

  const numberInputRef = useRef<HTMLInputElement | null>(null);
  const seriesInputRef = useRef<HTMLInputElement | null>(null);
  const dipBoxRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const syncPopoverScrollHint = () => {
    const el = popoverRef.current;
    if (!el) return;
    setPopoverScrollHint({
      top: el.scrollTop > 2,
      bot: el.scrollTop + el.clientHeight < el.scrollHeight - 2,
    });
  };

  useEffect(() => {
    if (openPin === null) return;
    syncPopoverScrollHint();
    const onPointerDown = (e: MouseEvent) => {
      if (dipBoxRef.current && !dipBoxRef.current.contains(e.target as Node)) {
        setOpenPin(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPin(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openPin]);

  const minEvenPins = Math.max(4, integration * baseIo + 2);
  const packageOptions = useMemo(() => {
    const opts = new Set<number>([minEvenPins]);
    if (minEvenPins <= 14) opts.add(14);
    if (minEvenPins <= 16) opts.add(16);
    return Array.from(opts)
      .sort((a, b) => a - b)
      .map((cnt) => ({ value: cnt, label: `DIP-${cnt} (${cnt}P)` }));
  }, [minEvenPins]);

  const integrationOptions = useMemo(
    () =>
      validIntegrations.map((n) => ({
        value: n,
        label: `${n}× (${n * baseIo} I/O)`,
      })),
    [validIntegrations, baseIo]
  );

  const allPins = useMemo(
    () => Array.from({ length: pinCount }, (_, i) => i + 1),
    [pinCount]
  );

  const pinSelectOptions = useMemo(
    () => allPins.map((p) => ({ value: p, label: `Pin ${p}` })),
    [allPins]
  );

  // Compact IX / OX options for each pin on the IC diagram
  const pinSignalOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [
      { value: 'NC', label: 'NC' },
    ];
    for (let u = 0; u < integration; u++) {
      const prefix = integration > 1 ? `${u + 1}` : '';
      for (const inp of detected.inputs) {
        const code = `${prefix}${toShortCode(inp.nodeId)}`;
        opts.push({
          value: `INPUT::${u}::${inp.nodeId}::${code}`,
          label: code,
        });
      }
      for (const out of detected.outputs) {
        const code = `${prefix}${toShortCode(out.nodeId)}`;
        opts.push({
          value: `OUTPUT::${u}::${out.nodeId}::${code}`,
          label: code,
        });
      }
    }
    return opts;
  }, [detected, integration]);

  const reassignCollisions = (
    nextPorts: EditablePort[],
    nextPinCount: number,
    nextVcc: number,
    nextGnd: number
  ): EditablePort[] => {
    const used = new Set<number>([nextVcc, nextGnd]);
    const free: number[] = [];
    for (let p = 1; p <= nextPinCount; p++) {
      if (!used.has(p)) free.push(p);
    }
    return nextPorts.map((port) => {
      if (
        port.pin >= 1 &&
        port.pin <= nextPinCount &&
        !used.has(port.pin)
      ) {
        used.add(port.pin);
        return port;
      }
      const fallback = free.find((p) => !used.has(p)) ?? 1;
      used.add(fallback);
      return { ...port, pin: fallback };
    });
  };

  const handleIntegrationChange = (nextN: number) => {
    const nextMinPins = Math.max(4, nextN * baseIo + 2);
    const nextVcc = nextMinPins;
    const nextGnd = Math.floor(nextMinPins / 2);
    setIntegration(nextN);
    setPinCount(nextMinPins);
    setVccPin(nextVcc);
    setGndPin(nextGnd);
    setPorts(
      buildIntegratedPorts(wires, nextN, nextMinPins, nextVcc, nextGnd)
    );
    setError(null);
  };

  const handlePackageChange = (nextCount: number) => {
    const nextVcc = nextCount;
    const nextGnd = Math.floor(nextCount / 2);
    setPinCount(nextCount);
    setVccPin(nextVcc);
    setGndPin(nextGnd);
    setPorts((prev) => reassignCollisions(prev, nextCount, nextVcc, nextGnd));
    setError(null);
  };

  const handleVccChange = (nextVcc: number) => {
    let nextGnd = gndPin;
    if (nextVcc === nextGnd) {
      nextGnd = nextVcc === 1 ? 2 : 1;
    }
    setVccPin(nextVcc);
    setGndPin(nextGnd);
    setPorts((prev) => reassignCollisions(prev, pinCount, nextVcc, nextGnd));
    setError(null);
  };

  const handleGndChange = (nextGnd: number) => {
    let nextVcc = vccPin;
    if (nextGnd === nextVcc) {
      nextVcc = nextGnd === pinCount ? pinCount - 1 : pinCount;
    }
    setGndPin(nextGnd);
    setVccPin(nextVcc);
    setPorts((prev) => reassignCollisions(prev, pinCount, nextVcc, nextGnd));
    setError(null);
  };

  const handlePinSignalChange = (pin: number, val: string) => {
    if (val === 'NC') {
      setPorts((prev) => prev.filter((p) => p.pin !== pin));
      return;
    }
    const [dir, unitStr, nodeId, code] = val.split('::');
    const direction = dir as 'INPUT' | 'OUTPUT';
    const unitIndex = Number(unitStr);

    setPorts((prev) => {
      const existing = prev.find((p) => p.pin === pin);
      if (existing) {
        return prev.map((p) =>
          p.pin === pin
            ? { ...p, sourceNodeId: nodeId, direction, label: code, unitIndex }
            : p
        );
      }
      return [
        ...prev,
        { sourceNodeId: nodeId, direction, label: code, pin, unitIndex },
      ];
    });
  };

  const cleanSeries = seriesCode.trim().toUpperCase().replace(/[^A-Z]/g, '');
  const cleanNumber = icNumber.trim().replace(/[^0-9]/g, '');
  const formattedSeries = (cleanSeries || 'AA').padEnd(2, 'A').slice(0, 2);
  const formattedNumber = (cleanNumber || '0001').padStart(4, '0').slice(0, 4);
  const composedName = `C-${formattedSeries}-${formattedNumber}`;
  const composedSeries = `C-${formattedSeries}-XXXX`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[A-Z]{2}$/.test(cleanSeries)) {
      setError('Codename (LL) must be exactly 2 capital English letters (A-Z).');
      return;
    }
    if (!/^[0-9]{4}$/.test(cleanNumber)) {
      setError('IC Number (XXXX) must be exactly 4 digits (0-9).');
      return;
    }
    if (vccPin === gndPin) {
      setError('VCC and GND must use different pins.');
      return;
    }

    const used = new Set<number>([vccPin, gndPin]);
    const pinBindings: Record<number, CustomIcPinBinding> = {};
    for (const p of ports) {
      if (used.has(p.pin)) {
        setError(`Pin ${p.pin} is assigned to multiple signals.`);
        return;
      }
      used.add(p.pin);
      pinBindings[p.pin] = {
        sourceNodeId: p.sourceNodeId,
        label: p.label.trim() || `P${p.pin}`,
        direction: p.direction,
        unitIndex: p.unitIndex,
      };
    }

    const blueprint: CustomIcBlueprint = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: composedName,
      series: composedSeries,
      description: description.trim() || `Custom IC (${composedName})`,
      pinCount,
      integration,
      vccPin,
      gndPin,
      pinBindings,
      ics: placedIcs.map((ic) => ({ ...ic })),
      wires: wires.map((w) => ({ ...w })),
    };

    onCreateCustomIc(blueprint);
    onClose();
  };

  if (!isOpen) return null;

  const half = pinCount / 2;
  // Standard DIP nomenclature: Notch on Left, Pin 1 at Bottom-Left
  // Top row runs right-to-left: [pinCount, pinCount-1, ..., half+1]
  // Bottom row runs left-to-right: [1, 2, ..., half]
  const topPins = Array.from({ length: half }, (_, i) => pinCount - i);
  const botPins = Array.from({ length: half }, (_, i) => i + 1);

  const renderPinControl = (pin: number, side: 'top' | 'bot') => {
    const isVcc = pin === vccPin;
    const isGnd = pin === gndPin;
    const bound = ports.find((p) => p.pin === pin);
    const val = bound
      ? `${bound.direction}::${bound.unitIndex}::${bound.sourceNodeId}::${bound.label}`
      : 'NC';
    const isOpenPopover = openPin === pin;

    const badgeText = isVcc
      ? 'VCC'
      : isGnd
        ? 'GND'
        : bound
          ? bound.label
          : 'NC';
    const badgeKind = isVcc
      ? 'vcc'
      : isGnd
        ? 'gnd'
        : bound
          ? bound.direction === 'INPUT'
            ? 'in'
            : 'out'
          : 'nc';

    const pinLead = (
      <div className={`ic-lead-assembly ${side}`}>
        <span className="ic-lead-tip" />
        <span className="ic-lead-shoulder" />
      </div>
    );

    const badge = (
      <span className={`ic-pin-badge ${badgeKind}`}>{badgeText}</span>
    );

    return (
      <div key={pin} className={`ic-pin-col ${side}`}>
        {isVcc || isGnd ? (
          <div
            className={`ic-pin-btn fixed ${side}`}
            title={`Pin ${pin}: ${badgeText} (change via ${badgeText} PIN selector above)`}
          >
            {side === 'top' ? (
              <>
                {badge}
                {pinLead}
              </>
            ) : (
              <>
                {pinLead}
                {badge}
              </>
            )}
          </div>
        ) : (
          <button
            type="button"
            className={`ic-pin-btn interactive ${side}${isOpenPopover ? ' active' : ''}`}
            onClick={() => setOpenPin(isOpenPopover ? null : pin)}
            title={`Click Pin ${pin} to assign signal`}
            aria-expanded={isOpenPopover}
            aria-label={`Pin ${pin} (${badgeText})`}
          >
            {side === 'top' ? (
              <>
                {badge}
                {pinLead}
              </>
            ) : (
              <>
                {pinLead}
                {badge}
              </>
            )}
          </button>
        )}

        {isOpenPopover && !isVcc && !isGnd && (
          <div
            ref={popoverRef}
            className={`ic-pin-popover ${side}`}
            role="listbox"
            aria-label={`Pin ${pin} signal options`}
            onScroll={syncPopoverScrollHint}
          >
            {popoverScrollHint.top && (
              <div className="hw-scroll-shadow top" aria-hidden="true" />
            )}
            {pinSignalOptions.map((opt) => {
              const isSelected = opt.value === val;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`ic-pin-popover-opt${isSelected ? ' selected' : ''}`}
                  onClick={() => {
                    handlePinSignalChange(pin, opt.value);
                    setOpenPin(null);
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
            {popoverScrollHint.bot && (
              <div className="hw-scroll-shadow bot" aria-hidden="true" />
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="hw-modal-backdrop" onClick={onClose}>
      <div className="hw-modal-chassis" onClick={(e) => e.stopPropagation()}>
        <span className="chassis-screw tl" />
        <span className="chassis-screw tr" />
        <span className="chassis-screw bl" />
        <span className="chassis-screw br" />

        <div className="hw-modal-header">
          <span className="hw-modal-tag">CUSTOM IC COMPILER</span>
          <span className="hw-modal-title">CONVERT CIRCUIT TO IC</span>
          <button
            type="button"
            className="hw-push-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <form className="hw-modal-body" onSubmit={handleSubmit}>
          <div className="hw-detect-banner">
            <span>
              AUTO-DETECTED: <strong>{detected.inputs.length} IN</strong> +{' '}
              <strong>{detected.outputs.length} OUT</strong> ={' '}
              <strong>{baseIo} I/O</strong>/unit
              {baseIo > 0 && baseIo % 2 !== 0
                ? ' (Odd I/O → even integration)'
                : ''}
            </span>
            <span>
              TOTAL: <strong>{integration * baseIo} I/O + 2 PWR = {pinCount} PINS</strong>
            </span>
          </div>

          {/* OTP Part Code + Description */}
          <div className="hw-otp-desc-row">
            <div className="hw-field">
              <span className="hw-field-lbl">PART CODE (C-LL-XXXX)</span>
              <div className="hw-otp-group">
                <span className="hw-otp-prefix">C</span>
                <span className="hw-otp-dash">-</span>
                <input
                  ref={seriesInputRef}
                  type="text"
                  maxLength={2}
                  className="hw-otp-box code"
                  value={seriesCode}
                  onChange={(e) => {
                    const v = e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z]/g, '');
                    setSeriesCode(v);
                    if (v.length === 2) {
                      numberInputRef.current?.focus();
                      numberInputRef.current?.select();
                    }
                  }}
                  placeholder="AA"
                  aria-label="Codename (2 capital letters)"
                  required
                />
                <span className="hw-otp-dash">-</span>
                <input
                  ref={numberInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  className="hw-otp-box num"
                  value={icNumber}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setIcNumber(v);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Backspace' && icNumber === '') {
                      seriesInputRef.current?.focus();
                    }
                  }}
                  placeholder="0001"
                  aria-label="IC number (4 digits)"
                  required
                />
              </div>
            </div>

            <label className="hw-field" style={{ flex: 1 }}>
              <span className="hw-field-lbl">DESCRIPTION</span>
              <input
                type="text"
                maxLength={80}
                className="hw-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what this custom IC does..."
              />
            </label>
          </div>

          {/* 4 Custom Hardware Dropdowns */}
          <div className="hw-selects-row">
            <div className="hw-field">
              <span className="hw-field-lbl">INTEGRATION</span>
              <HwSelect
                value={integration}
                options={integrationOptions}
                onChange={handleIntegrationChange}
                disabled={baseIo === 0}
                ariaLabel="Integration multiplier"
              />
            </div>

            <div className="hw-field">
              <span className="hw-field-lbl">PACKAGE</span>
              <HwSelect
                value={pinCount}
                options={packageOptions}
                onChange={handlePackageChange}
                ariaLabel="Package pin count"
              />
            </div>

            <div className="hw-field">
              <span className="hw-field-lbl">VCC PIN (+5V)</span>
              <HwSelect
                value={vccPin}
                options={pinSelectOptions}
                onChange={handleVccChange}
                ariaLabel="VCC Pin"
              />
            </div>

            <div className="hw-field">
              <span className="hw-field-lbl">GND PIN (0V)</span>
              <HwSelect
                value={gndPin}
                options={pinSelectOptions}
                onChange={handleGndChange}
                ariaLabel="GND Pin"
              />
            </div>
          </div>

          {/* Physical DIP IC Pin Diagram — Click Any Pin to Assign IX / OX */}
          <div className="hw-dip-diagram-box" ref={dipBoxRef}>
            <div className="hw-dip-hint">
              PIN 1 AT BOTTOM-LEFT (NOTCH LEFT) • CLICK ANY PIN TO ASSIGN SIGNAL
            </div>

            <div className="hw-dip-chip-assembly">
              <div
                className="hw-dip-pins-row"
                style={{ gridTemplateColumns: `repeat(${half}, minmax(48px, 1fr))` }}
              >
                {topPins.map((p) => renderPinControl(p, 'top'))}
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
                  <span className="hw-dip-part">{composedName}</span>
                  <span className="hw-dip-pkg">DIP-{pinCount}</span>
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
                {botPins.map((p) => renderPinControl(p, 'bot'))}
              </div>
            </div>
          </div>

          {error && <div className="hw-modal-error">{error}</div>}

          <div className="hw-modal-actions">
            <button type="button" className="hw-push-btn" onClick={onClose}>
              CANCEL
            </button>
            <button
              type="submit"
              className="hw-push-btn primary"
              disabled={ports.length === 0}
            >
              CREATE CUSTOM IC
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
