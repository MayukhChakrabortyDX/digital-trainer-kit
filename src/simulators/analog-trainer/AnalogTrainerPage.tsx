import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent, DragMoveEvent, DragStartEvent } from '@dnd-kit/core';
import { WireLayer } from '../ic-trainer/components/WireLayer';
import type { JumperWire } from '../ic-trainer/types/trainer';
import { AnalogBreadboard } from './components/AnalogBreadboard';
import type { BreadboardProbeItem } from './components/AnalogBreadboard';
import { AnalogComponentDragPreview } from './components/AnalogComponentGraphic';
import { AnalogComponentTray } from './components/AnalogComponentTray';
import type { AnalogTrayFilter } from './components/AnalogComponentTray';
import { FunctionGeneratorInstrument } from './components/FunctionGeneratorInstrument';
import type { FunctionGeneratorConfig } from './components/FunctionGeneratorInstrument';
import { InstrumentDock } from './components/InstrumentDock';
import { MultimeterInstrument } from './components/MultimeterInstrument';
import { OscilloscopeInstrument } from './components/OscilloscopeInstrument';
import { PowerSupplyInstrument } from './components/PowerSupplyInstrument';
import type { PowerSupplyConfig } from './components/PowerSupplyInstrument';
import { ProbeCableOverlay } from './components/ProbeCableOverlay';
import type { ProbeCableSpec } from './components/ProbeCableOverlay';
import {
  ANALOG_BB_COLS,
  ANALOG_RAIL_COLS,
  ANALOG_ROW_ORDER,
  buildDefaultPins,
  clientPointToAnalogHole,
  clientPointToAnyPin,
  isRailRow,
} from './data/breadboardGeometry';
import { getAnalogComponentDef } from './data/components';
import type {
  MultimeterMode,
  MultimeterSubMode,
} from './engine/analogSolver';
import { useAnalogDcWorker } from './engine/useAnalogWorker';
import type { ScopeConfig } from './engine/oscilloscopeEngine';
import './styles/analog.css';
import type {
  AnalogPinPos,
  AnalogRow,
  PlacedAnalogComponent,
} from './types/analog';

const WIRE_COLORS = [
  { name: 'Red', hex: '#ef4444' },
  { name: 'Black', hex: '#1e293b' },
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Green', hex: '#22c55e' },
  { name: 'Yellow', hex: '#eab308' },
  { name: 'Orange', hex: '#f97316' },
  { name: 'Purple', hex: '#a855f7' },
  { name: 'Cyan', hex: '#06b6d4' },
];

const FILTER_CYCLE: AnalogTrayFilter[] = [
  'ALL',
  'RESISTOR',
  'CAPACITOR',
  'DIODE',
  'TRANSISTOR',
  'BATTERY',
  'LED',
  'TRANSFORMER',
];

function pinsEqual(a: AnalogPinPos[], b: AnalogPinPos[]): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (p, i) => p.board === b[i].board && p.row === b[i].row && p.col === b[i].col
  );
}

export function AnalogTrainerPage() {
  const [placedComponents, setPlacedComponents] = useState<
    PlacedAnalogComponent[]
  >([]);
  const [wires, setWires] = useState<JumperWire[]>([]);
  const [wireColor, setWireColor] = useState<string>('#3b82f6');
  const [wireStart, setWireStart] = useState<string | null>(null);
  const [shiftHeld, setShiftHeld] = useState<boolean>(false);
  const [rearrangingWire, setRearrangingWire] = useState<JumperWire | null>(null);
  const wireDragJustStartedRef = useRef<boolean>(false);

  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [editingXfmr, setEditingXfmr] = useState<{
    id: string;
    x: number;
    y: number;
    n1Text: string;
    n2Text: string;
  } | null>(null);
  const [placingDefId, setPlacingDefId] = useState<string | null>(null);
  const [dndDraggingDefId, setDndDraggingDefId] = useState<string | null>(null);
  const [dndGhost, setDndGhost] = useState<{
    board: 1 | 2;
    row: AnalogRow;
    startCol: number;
  } | null>(null);
  const [filter, setFilter] = useState<AnalogTrayFilter>('ALL');

  // Standalone Multimeter #1 (Right Bank) & #2 (Left Bank)
  const [dmmOpen, setDmmOpen] = useState<boolean>(false);
  const [dmmMode, setDmmMode] = useState<MultimeterMode>('OHM');
  const [dmmSubMode, setDmmSubMode] = useState<MultimeterSubMode>('PRIMARY');
  const [redProbe, setRedProbe] = useState<string | null>(null);
  const [comProbe, setComProbe] = useState<string | null>(null);

  const [dmm2Open, setDmm2Open] = useState<boolean>(false);
  const [dmm2Mode, setDmm2Mode] = useState<MultimeterMode>('VOLT');
  const [dmm2SubMode, setDmm2SubMode] = useState<MultimeterSubMode>('PRIMARY');
  const [red2Probe, setRed2Probe] = useState<string | null>(null);
  const [com2Probe, setCom2Probe] = useState<string | null>(null);

  const [movingProbe, setMovingProbe] = useState<string | null>(null);
  const justDraggedRef = useRef<boolean>(false);

  // Function Generator #1 & #2
  const [fgOpen, setFgOpen] = useState<boolean>(false);
  const [fgConfig, setFgConfig] = useState<FunctionGeneratorConfig>({
    outputOn: true,
    waveform: 'SINE',
    frequencyHz: 1000,
    amplitudeVpp: 5.0,
    dcOffsetV: 0,
    dutyPercent: 50,
    load50Ohm: false,
    sweepOn: false,
    outHole: null,
    gndHole: null,
  });

  const [fg2Open, setFg2Open] = useState<boolean>(false);
  const [fg2Config, setFg2Config] = useState<FunctionGeneratorConfig>({
    outputOn: true,
    waveform: 'SQUARE',
    frequencyHz: 1000,
    amplitudeVpp: 5.0,
    dcOffsetV: 0,
    dutyPercent: 50,
    load50Ohm: false,
    sweepOn: false,
    outHole: null,
    gndHole: null,
  });

  // Oscilloscope #1 & #2
  const [oscOpen, setOscOpen] = useState<boolean>(false);
  const [scopeConfig, setScopeConfig] = useState<ScopeConfig>({
    running: true,
    timePerDivSec: 250e-6,
    triggerSource: 'CH1',
    triggerLevelV: 0,
    triggerEdge: 'RISING',
    ch1: {
      enabled: true,
      voltsPerDiv: 2,
      offsetDiv: 0,
      coupling: 'DC',
      probeHole: null,
      gndHole: null,
    },
    ch2: {
      enabled: true,
      voltsPerDiv: 2,
      offsetDiv: 0,
      coupling: 'DC',
      probeHole: null,
      gndHole: null,
    },
  });

  const [osc2Open, setOsc2Open] = useState<boolean>(false);
  const [scope2Config, setScope2Config] = useState<ScopeConfig>({
    running: true,
    timePerDivSec: 250e-6,
    triggerSource: 'CH1',
    triggerLevelV: 0,
    triggerEdge: 'RISING',
    ch1: {
      enabled: true,
      voltsPerDiv: 2,
      offsetDiv: 0,
      coupling: 'DC',
      probeHole: null,
      gndHole: null,
    },
    ch2: {
      enabled: true,
      voltsPerDiv: 2,
      offsetDiv: 0,
      coupling: 'DC',
      probeHole: null,
      gndHole: null,
    },
  });

  // DC Power Supply #1 & #2
  const [psuOpen, setPsuOpen] = useState<boolean>(false);
  const [psuConfig, setPsuConfig] = useState<PowerSupplyConfig>({
    powerOn: true,
    outputOn: true,
    activeChannel: 'CH1',
    trackingMode: 'INDEP',
    ocpEnabled: false,
    ch1Volts: 5.0,
    ch1CurrentLimit: 2.0,
    ch2Volts: 12.0,
    ch2CurrentLimit: 2.0,
    ch1PosHole: null,
    ch1NegHole: null,
    ch2PosHole: null,
    ch2NegHole: null,
  });

  const [psu2Open, setPsu2Open] = useState<boolean>(false);
  const [psu2Config, setPsu2Config] = useState<PowerSupplyConfig>({
    powerOn: true,
    outputOn: true,
    activeChannel: 'CH1',
    trackingMode: 'INDEP',
    ocpEnabled: false,
    ch1Volts: 5.0,
    ch1CurrentLimit: 2.0,
    ch2Volts: 12.0,
    ch2CurrentLimit: 2.0,
    ch1PosHole: null,
    ch1NegHole: null,
    ch2PosHole: null,
    ch2NegHole: null,
  });

  const [movingState, setMovingState] = useState<
    | {
        mode: 'pin';
        id: string;
        defId: string;
        pinIdx: number;
        origPins: AnalogPinPos[];
        nextPins: AnalogPinPos[];
        moved: boolean;
      }
    | {
        mode: 'comp';
        id: string;
        defId: string;
        anchorPinIdx: number;
        origPins: AnalogPinPos[];
        nextPins: AnalogPinPos[];
        moved: boolean;
      }
    | null
  >(null);

  const chassisRef = useRef<HTMLDivElement | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Shift') setShiftHeld(true);
      if (e.key === 'Escape') {
        if (rearrangingWire) {
          setWires((prev) => [...prev, rearrangingWire]);
          setRearrangingWire(null);
        }
        setWireStart(null);
        setPlacingDefId(null);
        setSelectedCompId(null);
        setEditingXfmr(null);
      } else if (
        !isEditingField &&
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedCompId
      ) {
        setPlacedComponents((prev) =>
          prev.filter((c) => c.id !== selectedCompId)
        );
        setSelectedCompId(null);
        setEditingXfmr((prev) => (prev?.id === selectedCompId ? null : prev));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
    };
    const onBlur = () => {
      setShiftHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [selectedCompId, rearrangingWire]);

  const addWire = useCallback(
    (from: string, to: string, colorOverride?: string) => {
      if (from === to) return;
      setWires((prev) => {
        const dup = prev.some(
          (w) =>
            (w.from === from && w.to === to) || (w.from === to && w.to === from)
        );
        if (dup) return prev;
        const id = `aw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        return [...prev, { id, from, to, color: colorOverride ?? wireColor }];
      });
    },
    [wireColor]
  );

  const handleDeleteWire = useCallback((id: string) => {
    if (id === 'probe-red') {
      setRedProbe(null);
      return;
    }
    if (id === 'probe-com') {
      setComProbe(null);
      return;
    }
    setWires((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const handlePickupWireEnd = useCallback(
    (wire: JumperWire, pickedEnd: 'from' | 'to', e: React.PointerEvent) => {
      e.preventDefault();
      if (wire.id === 'probe-red') {
        setRedProbe(null);
        setRearrangingWire(wire);
        setWireStart('dmm:red');
        wireDragJustStartedRef.current = true;
        return;
      }
      if (wire.id === 'probe-com') {
        setComProbe(null);
        setRearrangingWire(wire);
        setWireStart('dmm:com');
        wireDragJustStartedRef.current = true;
        return;
      }
      const anchorNode = pickedEnd === 'from' ? wire.to : wire.from;
      setPlacingDefId(null);
      setWires((prev) => prev.filter((w) => w.id !== wire.id));
      setRearrangingWire(wire);
      setWireStart(anchorNode);
      wireDragJustStartedRef.current = true;
    },
    []
  );

  useEffect(() => {
    if (!rearrangingWire) return;

    const onPointerUp = (e: PointerEvent) => {
      if (wireDragJustStartedRef.current) {
        wireDragJustStartedRef.current = false;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const holeEl = el?.closest?.('[data-node-id]') as HTMLElement | null;
      const targetNode = holeEl?.getAttribute('data-node-id');
      const anchorNode = wireStart;

      if (rearrangingWire.id === 'probe-red') {
        setRedProbe(
          targetNode && targetNode.startsWith('bb')
            ? targetNode
            : rearrangingWire.to
        );
      } else if (rearrangingWire.id === 'probe-com') {
        setComProbe(
          targetNode && targetNode.startsWith('bb')
            ? targetNode
            : rearrangingWire.to
        );
      } else if (
        targetNode &&
        anchorNode &&
        targetNode !== anchorNode &&
        !targetNode.startsWith('dmm:')
      ) {
        addWire(anchorNode, targetNode, rearrangingWire.color);
      } else {
        setWires((prev) => [...prev, rearrangingWire]);
      }
      setRearrangingWire(null);
      setWireStart(null);
    };

    window.addEventListener('pointerup', onPointerUp);
    return () => window.removeEventListener('pointerup', onPointerUp);
  }, [rearrangingWire, wireStart, addWire]);

  const assignProbeHole = useCallback((jackId: string, hole: string | null) => {
    switch (jackId) {
      case 'dmm:red':
        setRedProbe(hole);
        break;
      case 'dmm:com':
        setComProbe(hole);
        break;
      case 'dmm2:red':
        setRed2Probe(hole);
        break;
      case 'dmm2:com':
        setCom2Probe(hole);
        break;
      case 'fg:out':
        setFgConfig((p) => ({ ...p, outHole: hole }));
        break;
      case 'fg:gnd':
        setFgConfig((p) => ({ ...p, gndHole: hole }));
        break;
      case 'fg2:out':
        setFg2Config((p) => ({ ...p, outHole: hole }));
        break;
      case 'fg2:gnd':
        setFg2Config((p) => ({ ...p, gndHole: hole }));
        break;
      case 'osc:ch1':
        setScopeConfig((p) => ({ ...p, ch1: { ...p.ch1, probeHole: hole } }));
        break;
      case 'osc:ch1_gnd':
        setScopeConfig((p) => ({ ...p, ch1: { ...p.ch1, gndHole: hole } }));
        break;
      case 'osc:ch2':
        setScopeConfig((p) => ({ ...p, ch2: { ...p.ch2, probeHole: hole } }));
        break;
      case 'osc:ch2_gnd':
        setScopeConfig((p) => ({ ...p, ch2: { ...p.ch2, gndHole: hole } }));
        break;
      case 'osc2:ch1':
        setScope2Config((p) => ({ ...p, ch1: { ...p.ch1, probeHole: hole } }));
        break;
      case 'osc2:ch1_gnd':
        setScope2Config((p) => ({ ...p, ch1: { ...p.ch1, gndHole: hole } }));
        break;
      case 'osc2:ch2':
        setScope2Config((p) => ({ ...p, ch2: { ...p.ch2, probeHole: hole } }));
        break;
      case 'osc2:ch2_gnd':
        setScope2Config((p) => ({ ...p, ch2: { ...p.ch2, gndHole: hole } }));
        break;
      case 'psu:ch1_pos':
        setPsuConfig((p) => ({ ...p, ch1PosHole: hole }));
        break;
      case 'psu:ch1_neg':
        setPsuConfig((p) => ({ ...p, ch1NegHole: hole }));
        break;
      case 'psu:ch2_pos':
        setPsuConfig((p) => ({ ...p, ch2PosHole: hole }));
        break;
      case 'psu:ch2_neg':
        setPsuConfig((p) => ({ ...p, ch2NegHole: hole }));
        break;
      case 'psu2:ch1_pos':
        setPsu2Config((p) => ({ ...p, ch1PosHole: hole }));
        break;
      case 'psu2:ch1_neg':
        setPsu2Config((p) => ({ ...p, ch1NegHole: hole }));
        break;
      case 'psu2:ch2_pos':
        setPsu2Config((p) => ({ ...p, ch2PosHole: hole }));
        break;
      case 'psu2:ch2_neg':
        setPsu2Config((p) => ({ ...p, ch2NegHole: hole }));
        break;
    }
  }, []);

  const isInstrumentJack = (id: string) =>
    id.startsWith('dmm:') ||
    id.startsWith('dmm2:') ||
    id.startsWith('fg:') ||
    id.startsWith('fg2:') ||
    id.startsWith('osc:') ||
    id.startsWith('osc2:') ||
    id.startsWith('psu:') ||
    id.startsWith('psu2:');

  const handleBenchClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (placingDefId) return;
      if (justDraggedRef.current) {
        justDraggedRef.current = false;
        return;
      }
      if (rearrangingWire || wireDragJustStartedRef.current) {
        wireDragJustStartedRef.current = false;
        return;
      }
      const target = e.target as HTMLElement | null;
      const holeEl = target?.closest?.(
        '[data-node-id], [data-pin-hole-id]'
      ) as HTMLElement | null;
      const nodeId =
        holeEl?.getAttribute('data-node-id') ??
        holeEl?.getAttribute('data-pin-hole-id');
      if (!nodeId) {
        setSelectedCompId(null);
        return;
      }
      if (!wireStart) {
        setWireStart(nodeId);
      } else {
        if (isInstrumentJack(wireStart) && nodeId.startsWith('bb')) {
          assignProbeHole(wireStart, nodeId);
        } else if (wireStart !== nodeId && !isInstrumentJack(nodeId)) {
          addWire(wireStart, nodeId);
        }
        setWireStart(null);
      }
    },
    [placingDefId, rearrangingWire, wireStart, addWire, assignProbeHole]
  );

  const handlePlaceComponent = useCallback(
    (defId: string, row: AnalogRow, startCol: number, board: 1 | 2) => {
      const def = getAnalogComponentDef(defId);
      if (!def) return;
      const id = `acomp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const pins = buildDefaultPins(
        board,
        row,
        startCol,
        def.pinCount,
        def.defaultColSpan
      );
      setPlacedComponents((prev) => [
        ...prev,
        {
          id,
          defId,
          pins,
          ...(def.kind === 'TRANSFORMER' ? { turnsRatio: { n1: 100, n2: 100 } } : {}),
        },
      ]);
      setSelectedCompId(id);
      setPlacingDefId(null);
    },
    []
  );

  const handleRemoveComponent = useCallback((id: string) => {
    setPlacedComponents((prev) => prev.filter((c) => c.id !== id));
    setSelectedCompId((prev) => (prev === id ? null : prev));
    setEditingXfmr((prev) => (prev?.id === id ? null : prev));
  }, []);

  const handleEditComponent = useCallback(
    (comp: PlacedAnalogComponent, clientX: number, clientY: number) => {
      setSelectedCompId(comp.id);
      setEditingXfmr({
        id: comp.id,
        x: clientX,
        y: clientY,
        n1Text: String(comp.turnsRatio?.n1 ?? 100),
        n2Text: String(comp.turnsRatio?.n2 ?? 100),
      });
    },
    []
  );

  const handleUpdateXfmrTurns = useCallback(
    (id: string, n1: number, n2: number) => {
      const safeN1 = Math.max(1, Math.min(10000, Math.round(n1) || 1));
      const safeN2 = Math.max(1, Math.min(10000, Math.round(n2) || 1));
      setPlacedComponents((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, turnsRatio: { n1: safeN1, n2: safeN2 } } : c
        )
      );
    },
    []
  );

  const handleStartMovePin = useCallback(
    (comp: PlacedAnalogComponent, pinIdx: number) => {
      setSelectedCompId(comp.id);
      setMovingState({
        mode: 'pin',
        id: comp.id,
        defId: comp.defId,
        pinIdx,
        origPins: comp.pins,
        nextPins: comp.pins,
        moved: false,
      });
    },
    []
  );

  const handleStartMoveComponent = useCallback(
    (comp: PlacedAnalogComponent, anchorPinIdx: number) => {
      setSelectedCompId(comp.id);
      setMovingState({
        mode: 'comp',
        id: comp.id,
        defId: comp.defId,
        anchorPinIdx,
        origPins: comp.pins,
        nextPins: comp.pins,
        moved: false,
      });
    },
    []
  );

  useEffect(() => {
    if (!movingState) return;

    const onMouseMove = (e: MouseEvent) => {
      if (!chassisRef.current) return;
      const svgs = Array.from(
        chassisRef.current.querySelectorAll('svg[data-board]')
      ) as SVGSVGElement[];

      let targetBoard: 1 | 2 = movingState.origPins[0]?.board ?? 1;
      let targetSvg: SVGSVGElement | null = null;
      for (const s of svgs) {
        const r = s.getBoundingClientRect();
        if (e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) {
          targetSvg = s;
          targetBoard = Number(s.getAttribute('data-board')) === 2 ? 2 : 1;
          break;
        }
      }
      if (!targetSvg) return;

      const targetPin = clientPointToAnyPin(
        targetSvg,
        e.clientX,
        e.clientY,
        targetBoard
      );

      if (movingState.mode === 'pin') {
        setMovingState((prev) => {
          if (!prev || prev.mode !== 'pin') return prev;
          const nextPins = prev.origPins.map((p, idx) =>
            idx === prev.pinIdx
              ? { ...targetPin, board: prev.origPins[prev.pinIdx].board }
              : p
          );
          return {
            ...prev,
            nextPins,
            moved: prev.moved || !pinsEqual(prev.origPins, nextPins),
          };
        });
      } else {
        setMovingState((prev) => {
          if (!prev || prev.mode !== 'comp') return prev;
          const anchorOrig = prev.origPins[prev.anchorPinIdx];
          if (!anchorOrig) return prev;
          const dRow =
            ANALOG_ROW_ORDER.indexOf(targetPin.row) -
            ANALOG_ROW_ORDER.indexOf(anchorOrig.row);
          const dCol = targetPin.col - anchorOrig.col;

          const translated = prev.origPins.map((p) => {
            const nextRowIdx = Math.max(
              0,
              Math.min(
                ANALOG_ROW_ORDER.length - 1,
                ANALOG_ROW_ORDER.indexOf(p.row) + dRow
              )
            );
            const nextRow = ANALOG_ROW_ORDER[nextRowIdx];
            const maxCol = isRailRow(nextRow) ? ANALOG_RAIL_COLS : ANALOG_BB_COLS;
            const nextCol = Math.max(1, Math.min(maxCol, p.col + dCol));
            return { board: targetBoard, row: nextRow, col: nextCol };
          });

          return {
            ...prev,
            nextPins: translated,
            moved: prev.moved || !pinsEqual(prev.origPins, translated),
          };
        });
      }
    };

    const onMouseUp = () => {
      if (movingState.moved) {
        setPlacedComponents((prev) =>
          prev.map((c) =>
            c.id === movingState.id ? { ...c, pins: movingState.nextPins } : c
          )
        );
        justDraggedRef.current = true;
        window.setTimeout(() => {
          justDraggedRef.current = false;
        }, 0);
      }
      setMovingState(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [movingState]);

  // Dragging a placed multimeter probe needle directly on the breadboard
  useEffect(() => {
    if (!movingProbe) return;

    const onMouseMove = (e: MouseEvent) => {
      if (!chassisRef.current) return;
      const svgs = Array.from(
        chassisRef.current.querySelectorAll('svg[data-board]')
      ) as SVGSVGElement[];

      let targetBoard: 1 | 2 = 1;
      let targetSvg: SVGSVGElement | null = null;
      for (const s of svgs) {
        const r = s.getBoundingClientRect();
        if (e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) {
          targetSvg = s;
          targetBoard = Number(s.getAttribute('data-board')) === 2 ? 2 : 1;
          break;
        }
      }
      if (!targetSvg) return;

      const pin = clientPointToAnyPin(
        targetSvg,
        e.clientX,
        e.clientY,
        targetBoard
      );
      const nextNode = `bb${pin.board}:${pin.row}:${pin.col}`;
      assignProbeHole(movingProbe, nextNode);
    };

    const onMouseUp = () => {
      justDraggedRef.current = true;
      window.setTimeout(() => {
        justDraggedRef.current = false;
      }, 0);
      setMovingProbe(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [movingProbe, assignProbeHole]);

  const handleDragStart = (event: DragStartEvent) => {
    const defId = event.active.data.current?.defId as string | undefined;
    if (defId) {
      setDndDraggingDefId(defId);
      setPlacingDefId(null);
      setDndGhost(null);
    }
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const defId = event.active.data.current?.defId as string | undefined;
    if (!defId || !event.over) {
      if (dndGhost !== null) setDndGhost(null);
      return;
    }
    const overId = String(event.over.id);
    if (overId !== 'analog-bb-1' && overId !== 'analog-bb-2') {
      if (dndGhost !== null) setDndGhost(null);
      return;
    }
    const board: 1 | 2 = overId === 'analog-bb-2' ? 2 : 1;
    const svgEl = chassisRef.current?.querySelector(
      `svg[data-board="${board}"]`
    ) as SVGSVGElement | null;
    const def = getAnalogComponentDef(defId);
    if (!svgEl || !def) return;

    const activator = event.activatorEvent as PointerEvent;
    const dropX = activator.clientX + event.delta.x;
    const dropY = activator.clientY + event.delta.y;
    const centerOffset = Math.floor(def.defaultColSpan / 2);
    const hole = clientPointToAnalogHole(
      svgEl,
      dropX,
      dropY,
      def.defaultColSpan,
      centerOffset
    );
    setDndGhost({ board, row: hole.row, startCol: hole.startCol });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const defId = event.active.data.current?.defId as string | undefined;
    setDndDraggingDefId(null);
    setDndGhost(null);
    if (!defId || !event.over) return;

    const overId = String(event.over.id);
    if (overId !== 'analog-bb-1' && overId !== 'analog-bb-2') return;

    const board: 1 | 2 = overId === 'analog-bb-2' ? 2 : 1;
    const svgEl = chassisRef.current?.querySelector(
      `svg[data-board="${board}"]`
    ) as SVGSVGElement | null;
    const def = getAnalogComponentDef(defId);
    if (!svgEl || !def) return;

    const activator = event.activatorEvent as PointerEvent;
    const dropX = activator.clientX + event.delta.x;
    const dropY = activator.clientY + event.delta.y;
    const centerOffset = Math.floor(def.defaultColSpan / 2);
    const hole = clientPointToAnalogHole(
      svgEl,
      dropX,
      dropY,
      def.defaultColSpan,
      centerOffset
    );
    handlePlaceComponent(defId, hole.row, hole.startCol, board);
  };

  const dcSolution = useAnalogDcWorker({
    components: placedComponents,
    wires,
    fg: fgConfig,
    fg2: fg2Config,
    psu: psuConfig,
    psu2: psu2Config,
    dmmMode,
    dmmSubMode,
    redProbe,
    comProbe,
    dmm2Mode,
    dmm2SubMode,
    red2Probe,
    com2Probe,
  });
  const dmmReading = dcSolution.dmmReading;
  const dmm2Reading = dcSolution.dmm2Reading;

  const handleStartJackWire = useCallback(
    (jackId: string) => {
      setPlacingDefId(null);
      setWireStart((prev) => {
        if (prev && prev.startsWith('bb')) {
          assignProbeHole(jackId, prev);
          return null;
        }
        return prev === jackId ? null : jackId;
      });
    },
    [assignProbeHole]
  );

  const handleStartMoveProbe = useCallback((p: string) => {
    setMovingProbe(p);
  }, []);

  const handleDetachProbe = useCallback(
    (p: string) => {
      assignProbeHole(p, null);
    },
    [assignProbeHole]
  );

  const boardProbes: BreadboardProbeItem[] = useMemo(
    () => [
      { kind: 'dmm:red', node: redProbe, body: '#dc2626', accent: '#f87171', label: 'DMM1 RED (+)' },
      { kind: 'dmm:com', node: comProbe, body: '#1f2937', accent: '#4b5563', label: 'DMM1 COM (−)' },
      { kind: 'fg:out', node: fgConfig.outHole, body: '#d97706', accent: '#fbbf24', label: 'FG1 OUT (+)' },
      { kind: 'fg:gnd', node: fgConfig.gndHole, body: '#334155', accent: '#64748b', label: 'FG1 GND (−)' },
      { kind: 'osc:ch1', node: scopeConfig.ch1.probeHole, body: '#ca8a04', accent: '#facc15', label: 'DSO1 CH1+' },
      { kind: 'osc:ch1_gnd', node: scopeConfig.ch1.gndHole ?? null, body: '#334155', accent: '#64748b', label: 'DSO1 CH1−' },
      { kind: 'osc:ch2', node: scopeConfig.ch2.probeHole, body: '#0284c7', accent: '#38bdf8', label: 'DSO1 CH2+' },
      { kind: 'osc:ch2_gnd', node: scopeConfig.ch2.gndHole ?? null, body: '#334155', accent: '#64748b', label: 'DSO1 CH2−' },
      { kind: 'psu:ch1_pos', node: psuConfig.ch1PosHole, body: '#dc2626', accent: '#fca5a5', label: 'PSU1 CH1 +' },
      { kind: 'psu:ch1_neg', node: psuConfig.ch1NegHole, body: '#1e293b', accent: '#475569', label: 'PSU1 CH1 −' },
      { kind: 'psu:ch2_pos', node: psuConfig.ch2PosHole, body: '#ea580c', accent: '#fdba74', label: 'PSU1 CH2 +' },
      { kind: 'psu:ch2_neg', node: psuConfig.ch2NegHole, body: '#334155', accent: '#64748b', label: 'PSU1 CH2 −' },
      { kind: 'dmm2:red', node: red2Probe, body: '#dc2626', accent: '#f87171', label: 'DMM2 RED (+)' },
      { kind: 'dmm2:com', node: com2Probe, body: '#1f2937', accent: '#4b5563', label: 'DMM2 COM (−)' },
      { kind: 'fg2:out', node: fg2Config.outHole, body: '#d97706', accent: '#fbbf24', label: 'FG2 OUT (+)' },
      { kind: 'fg2:gnd', node: fg2Config.gndHole, body: '#334155', accent: '#64748b', label: 'FG2 GND (−)' },
      { kind: 'osc2:ch1', node: scope2Config.ch1.probeHole, body: '#ca8a04', accent: '#facc15', label: 'DSO2 CH1+' },
      { kind: 'osc2:ch1_gnd', node: scope2Config.ch1.gndHole ?? null, body: '#334155', accent: '#64748b', label: 'DSO2 CH1−' },
      { kind: 'osc2:ch2', node: scope2Config.ch2.probeHole, body: '#0284c7', accent: '#38bdf8', label: 'DSO2 CH2+' },
      { kind: 'osc2:ch2_gnd', node: scope2Config.ch2.gndHole ?? null, body: '#334155', accent: '#64748b', label: 'DSO2 CH2−' },
      { kind: 'psu2:ch1_pos', node: psu2Config.ch1PosHole, body: '#dc2626', accent: '#fca5a5', label: 'PSU2 CH1 +' },
      { kind: 'psu2:ch1_neg', node: psu2Config.ch1NegHole, body: '#1e293b', accent: '#475569', label: 'PSU2 CH1 −' },
      { kind: 'psu2:ch2_pos', node: psu2Config.ch2PosHole, body: '#ea580c', accent: '#fdba74', label: 'PSU2 CH2 +' },
      { kind: 'psu2:ch2_neg', node: psu2Config.ch2NegHole, body: '#334155', accent: '#64748b', label: 'PSU2 CH2 −' },
    ],
    [
      redProbe,
      comProbe,
      fgConfig.outHole,
      fgConfig.gndHole,
      scopeConfig.ch1.probeHole,
      scopeConfig.ch1.gndHole,
      scopeConfig.ch2.probeHole,
      scopeConfig.ch2.gndHole,
      psuConfig.ch1PosHole,
      psuConfig.ch1NegHole,
      psuConfig.ch2PosHole,
      psuConfig.ch2NegHole,
      red2Probe,
      com2Probe,
      fg2Config.outHole,
      fg2Config.gndHole,
      scope2Config.ch1.probeHole,
      scope2Config.ch1.gndHole,
      scope2Config.ch2.probeHole,
      scope2Config.ch2.gndHole,
      psu2Config.ch1PosHole,
      psu2Config.ch1NegHole,
      psu2Config.ch2PosHole,
      psu2Config.ch2NegHole,
    ]
  );

  const probeCables: ProbeCableSpec[] = useMemo(
    () => [
      { id: 'dmm1-red', plugId: 'dmm:red', targetHole: redProbe, color: '#dc2626' },
      { id: 'dmm1-com', plugId: 'dmm:com', targetHole: comProbe, color: '#1f2937' },
      { id: 'fg1-out', plugId: 'fg:out', targetHole: fgConfig.outHole, color: '#d97706' },
      { id: 'fg1-gnd', plugId: 'fg:gnd', targetHole: fgConfig.gndHole, color: '#334155' },
      { id: 'osc1-ch1', plugId: 'osc:ch1', targetHole: scopeConfig.ch1.probeHole, color: '#eab308' },
      { id: 'osc1-ch1g', plugId: 'osc:ch1_gnd', targetHole: scopeConfig.ch1.gndHole ?? null, color: '#334155' },
      { id: 'osc1-ch2', plugId: 'osc:ch2', targetHole: scopeConfig.ch2.probeHole, color: '#0ea5e9' },
      { id: 'osc1-ch2g', plugId: 'osc:ch2_gnd', targetHole: scopeConfig.ch2.gndHole ?? null, color: '#334155' },
      { id: 'psu1-c1p', plugId: 'psu:ch1_pos', targetHole: psuConfig.ch1PosHole, color: '#ef4444' },
      { id: 'psu1-c1n', plugId: 'psu:ch1_neg', targetHole: psuConfig.ch1NegHole, color: '#1f2937' },
      { id: 'psu1-c2p', plugId: 'psu:ch2_pos', targetHole: psuConfig.ch2PosHole, color: '#f97316' },
      { id: 'psu1-c2n', plugId: 'psu:ch2_neg', targetHole: psuConfig.ch2NegHole, color: '#334155' },
      { id: 'dmm2-red', plugId: 'dmm2:red', targetHole: red2Probe, color: '#dc2626' },
      { id: 'dmm2-com', plugId: 'dmm2:com', targetHole: com2Probe, color: '#1f2937' },
      { id: 'fg2-out', plugId: 'fg2:out', targetHole: fg2Config.outHole, color: '#d97706' },
      { id: 'fg2-gnd', plugId: 'fg2:gnd', targetHole: fg2Config.gndHole, color: '#334155' },
      { id: 'osc2-ch1', plugId: 'osc2:ch1', targetHole: scope2Config.ch1.probeHole, color: '#eab308' },
      { id: 'osc2-ch1g', plugId: 'osc2:ch1_gnd', targetHole: scope2Config.ch1.gndHole ?? null, color: '#334155' },
      { id: 'osc2-ch2', plugId: 'osc2:ch2', targetHole: scope2Config.ch2.probeHole, color: '#0ea5e9' },
      { id: 'osc2-ch2g', plugId: 'osc2:ch2_gnd', targetHole: scope2Config.ch2.gndHole ?? null, color: '#334155' },
      { id: 'psu2-c1p', plugId: 'psu2:ch1_pos', targetHole: psu2Config.ch1PosHole, color: '#ef4444' },
      { id: 'psu2-c1n', plugId: 'psu2:ch1_neg', targetHole: psu2Config.ch1NegHole, color: '#1f2937' },
      { id: 'psu2-c2p', plugId: 'psu2:ch2_pos', targetHole: psu2Config.ch2PosHole, color: '#f97316' },
      { id: 'psu2-c2n', plugId: 'psu2:ch2_neg', targetHole: psu2Config.ch2NegHole, color: '#334155' },
    ],
    [
      redProbe,
      comProbe,
      fgConfig.outHole,
      fgConfig.gndHole,
      scopeConfig.ch1.probeHole,
      scopeConfig.ch1.gndHole,
      scopeConfig.ch2.probeHole,
      scopeConfig.ch2.gndHole,
      psuConfig.ch1PosHole,
      psuConfig.ch1NegHole,
      psuConfig.ch2PosHole,
      psuConfig.ch2NegHole,
      red2Probe,
      com2Probe,
      fg2Config.outHole,
      fg2Config.gndHole,
      scope2Config.ch1.probeHole,
      scope2Config.ch1.gndHole,
      scope2Config.ch2.probeHole,
      scope2Config.ch2.gndHole,
      psu2Config.ch1PosHole,
      psu2Config.ch1NegHole,
      psu2Config.ch2PosHole,
      psu2Config.ch2NegHole,
    ]
  );

  const movingPreview = useMemo(
    () =>
      movingState
        ? {
            id: movingState.id,
            defId: movingState.defId,
            pins: movingState.nextPins,
            moved: movingState.moved,
          }
        : null,
    [movingState]
  );

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
    >
      <div className="analog-app">
        <div
          className="analog-chassis"
          ref={chassisRef}
          onClick={handleBenchClick}
          onContextMenu={(e) => {
            if (wireStart) {
              e.preventDefault();
              setWireStart(null);
            }
          }}
        >
          <span className="chassis-screw tl" />
          <span className="chassis-screw tr" />
          <span className="chassis-screw bl" />
          <span className="chassis-screw br" />

          <div className="analog-header-row" onClick={(e) => e.stopPropagation()}>
            <span className="dt-model-tag">University Institute of Technology</span>

            <div className="analog-wire-controls">
              <div className="hw-wire-spool" title="Jumper Wire Color">
                <span className="hw-ctrl-lbl">WIRE</span>
                {WIRE_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    className={`wire-swatch ${wireColor === c.hex ? 'active' : ''}`}
                    style={{ backgroundColor: c.hex }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setWireColor(c.hex);
                    }}
                    title={c.name}
                  />
                ))}
              </div>
              <button
                type="button"
                className="hw-push-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setWires([]);
                  setWireStart(null);
                }}
                title="Clear all jumper wires"
              >
                CLR WIRES
              </button>
            </div>

            <span className="dt-main-title">ANALOG ELECTRONICS TRAINER</span>
          </div>

          <div className="analog-workspace-row">
            {/* Left-Side Bench Instruments Cluster (Bank 2) */}
            <InstrumentDock
              side="left"
              bankTag="BANK 2"
              prefix="2"
              wireStart={wireStart}
              onStartJackWire={handleStartJackWire}
              psuOpen={psu2Open}
              onTogglePsu={() => setPsu2Open((o) => !o)}
              psuConfig={psu2Config}
              onClearPsu={() => {
                setPsu2Config((p) => ({
                  ...p,
                  ch1PosHole: null,
                  ch1NegHole: null,
                  ch2PosHole: null,
                  ch2NegHole: null,
                }));
                if (wireStart?.startsWith('psu2:')) setWireStart(null);
              }}
              dmmOpen={dmm2Open}
              onToggleDmm={() => setDmm2Open((o) => !o)}
              redProbe={red2Probe}
              comProbe={com2Probe}
              onClearDmm={() => {
                setRed2Probe(null);
                setCom2Probe(null);
                if (wireStart?.startsWith('dmm2:')) setWireStart(null);
              }}
              fgOpen={fg2Open}
              onToggleFg={() => setFg2Open((o) => !o)}
              fgConfig={fg2Config}
              onClearFg={() => {
                setFg2Config((p) => ({ ...p, outHole: null, gndHole: null }));
                if (wireStart?.startsWith('fg2:')) setWireStart(null);
              }}
              oscOpen={osc2Open}
              onToggleOsc={() => setOsc2Open((o) => !o)}
              scopeConfig={scope2Config}
              onClearOsc={() => {
                setScope2Config((p) => ({
                  ...p,
                  ch1: { ...p.ch1, probeHole: null, gndHole: null },
                  ch2: { ...p.ch2, probeHole: null, gndHole: null },
                }));
                if (wireStart?.startsWith('osc2:')) setWireStart(null);
              }}
            />

            <div className="analog-boards-bay">
              <AnalogBreadboard
                board={1}
                placedComponents={placedComponents}
                ledGlows={dcSolution.ledGlows}
                selectedCompId={selectedCompId}
                placingDefId={placingDefId}
                dndDraggingDefId={dndDraggingDefId}
                dndGhost={dndGhost && dndGhost.board === 1 ? dndGhost : null}
                wireStart={wireStart}
                probes={boardProbes}
                isWiringMode={shiftHeld || wireStart !== null}
                movingPreview={movingPreview}
                onPlaceComponent={handlePlaceComponent}
                onStartMovePin={handleStartMovePin}
                onStartMoveComponent={handleStartMoveComponent}
                onSelectComponent={setSelectedCompId}
                onRemoveComponent={handleRemoveComponent}
                onEditComponent={handleEditComponent}
                onStartMoveProbe={handleStartMoveProbe}
                onDetachProbe={handleDetachProbe}
              />
              <AnalogBreadboard
                board={2}
                placedComponents={placedComponents}
                ledGlows={dcSolution.ledGlows}
                selectedCompId={selectedCompId}
                placingDefId={placingDefId}
                dndDraggingDefId={dndDraggingDefId}
                dndGhost={dndGhost && dndGhost.board === 2 ? dndGhost : null}
                wireStart={wireStart}
                probes={boardProbes}
                isWiringMode={shiftHeld || wireStart !== null}
                movingPreview={movingPreview}
                onPlaceComponent={handlePlaceComponent}
                onStartMovePin={handleStartMovePin}
                onStartMoveComponent={handleStartMoveComponent}
                onSelectComponent={setSelectedCompId}
                onRemoveComponent={handleRemoveComponent}
                onEditComponent={handleEditComponent}
                onStartMoveProbe={handleStartMoveProbe}
                onDetachProbe={handleDetachProbe}
              />
            </div>

            {/* Right-Side Bench Instruments Cluster (Bank 1) */}
            <InstrumentDock
              side="right"
              bankTag="BANK 1"
              prefix=""
              wireStart={wireStart}
              onStartJackWire={handleStartJackWire}
              psuOpen={psuOpen}
              onTogglePsu={() => setPsuOpen((o) => !o)}
              psuConfig={psuConfig}
              onClearPsu={() => {
                setPsuConfig((p) => ({
                  ...p,
                  ch1PosHole: null,
                  ch1NegHole: null,
                  ch2PosHole: null,
                  ch2NegHole: null,
                }));
                if (wireStart?.startsWith('psu:')) setWireStart(null);
              }}
              dmmOpen={dmmOpen}
              onToggleDmm={() => setDmmOpen((o) => !o)}
              redProbe={redProbe}
              comProbe={comProbe}
              onClearDmm={() => {
                setRedProbe(null);
                setComProbe(null);
                if (wireStart?.startsWith('dmm:')) setWireStart(null);
              }}
              fgOpen={fgOpen}
              onToggleFg={() => setFgOpen((o) => !o)}
              fgConfig={fgConfig}
              onClearFg={() => {
                setFgConfig((p) => ({ ...p, outHole: null, gndHole: null }));
                if (wireStart?.startsWith('fg:')) setWireStart(null);
              }}
              oscOpen={oscOpen}
              onToggleOsc={() => setOscOpen((o) => !o)}
              scopeConfig={scopeConfig}
              onClearOsc={() => {
                setScopeConfig((p) => ({
                  ...p,
                  ch1: { ...p.ch1, probeHole: null, gndHole: null },
                  ch2: { ...p.ch2, probeHole: null, gndHole: null },
                }));
                if (wireStart?.startsWith('osc:')) setWireStart(null);
              }}
            />
          </div>

          <AnalogComponentTray
            filter={filter}
            onCycleFilter={() =>
              setFilter((prev) => {
                const i = FILTER_CYCLE.indexOf(prev);
                return FILTER_CYCLE[(i + 1) % FILTER_CYCLE.length];
              })
            }
            placingDefId={placingDefId}
            onSelectForPlace={(defId) => {
              setWireStart(null);
              setPlacingDefId((prev) => (prev === defId ? null : defId));
            }}
          />

          <WireLayer
            benchRef={chassisRef}
            wires={wires}
            wireStart={wireStart && isInstrumentJack(wireStart) ? null : wireStart}
            isWiringMode={shiftHeld || wireStart !== null}
            activeColor={rearrangingWire?.color ?? wireColor}
            onDeleteWire={handleDeleteWire}
            onPickupWireEnd={handlePickupWireEnd}
          />
        </div>
      </div>

      {/* Bank 1 Instruments */}
      <FunctionGeneratorInstrument
        isOpen={fgOpen}
        onClose={() => setFgOpen(false)}
        config={fgConfig}
        onChange={setFgConfig}
        labelSuffix="#1"
      />
      <MultimeterInstrument
        isOpen={dmmOpen}
        onClose={() => setDmmOpen(false)}
        mode={dmmMode}
        subMode={dmmSubMode}
        onChangeMode={(m) => {
          setDmmMode(m);
          setDmmSubMode('PRIMARY');
        }}
        onToggleSubMode={() =>
          setDmmSubMode((prev) =>
            prev === 'PRIMARY' ? 'SECONDARY' : 'PRIMARY'
          )
        }
        reading={dmmReading}
        labelSuffix="#1"
      />
      <OscilloscopeInstrument
        isOpen={oscOpen}
        onClose={() => setOscOpen(false)}
        config={scopeConfig}
        onChange={setScopeConfig}
        placedComponents={placedComponents}
        wires={wires}
        fgConfig={fgConfig}
        psuConfig={psuConfig}
        extraFgs={[fg2Config]}
        extraPsus={[psu2Config]}
        labelSuffix="#1"
      />
      <PowerSupplyInstrument
        isOpen={psuOpen}
        onClose={() => setPsuOpen(false)}
        config={psuConfig}
        onChange={setPsuConfig}
        ch1LoadAmps={dcSolution.psuCh1Amps ?? 0}
        ch2LoadAmps={dcSolution.psuCh2Amps ?? 0}
        labelSuffix="#1"
      />

      {/* Bank 2 Instruments */}
      <FunctionGeneratorInstrument
        isOpen={fg2Open}
        onClose={() => setFg2Open(false)}
        config={fg2Config}
        onChange={setFg2Config}
        labelSuffix="#2"
        initialPos={{ x: 64, y: 120 }}
      />
      <MultimeterInstrument
        isOpen={dmm2Open}
        onClose={() => setDmm2Open(false)}
        mode={dmm2Mode}
        subMode={dmm2SubMode}
        onChangeMode={(m) => {
          setDmm2Mode(m);
          setDmm2SubMode('PRIMARY');
        }}
        onToggleSubMode={() =>
          setDmm2SubMode((prev) =>
            prev === 'PRIMARY' ? 'SECONDARY' : 'PRIMARY'
          )
        }
        reading={dmm2Reading}
        labelSuffix="#2"
        initialPos={{ x: 64, y: 100 }}
      />
      <OscilloscopeInstrument
        isOpen={osc2Open}
        onClose={() => setOsc2Open(false)}
        config={scope2Config}
        onChange={setScope2Config}
        placedComponents={placedComponents}
        wires={wires}
        fgConfig={fgConfig}
        psuConfig={psuConfig}
        extraFgs={[fg2Config]}
        extraPsus={[psu2Config]}
        labelSuffix="#2"
        initialPos={{ x: 120, y: 340 }}
      />
      <PowerSupplyInstrument
        isOpen={psu2Open}
        onClose={() => setPsu2Open(false)}
        config={psu2Config}
        onChange={setPsu2Config}
        ch1LoadAmps={dcSolution.psu2Ch1Amps ?? 0}
        ch2LoadAmps={dcSolution.psu2Ch2Amps ?? 0}
        labelSuffix="#2"
        initialPos={{ x: 560, y: 120 }}
      />

      <ProbeCableOverlay
        cables={probeCables}
        wireStart={wireStart}
        isWiringMode={shiftHeld || wireStart !== null}
      />

      {editingXfmr && (() => {
        const comp = placedComponents.find((c) => c.id === editingXfmr.id);
        if (!comp) return null;
        const n1 = comp.turnsRatio?.n1 ?? 100;
        const n2 = comp.turnsRatio?.n2 ?? 100;
        const ratio = n2 / Math.max(1, n1);
        const left = Math.min(window.innerWidth - 260, Math.max(12, editingXfmr.x + 12));
        const top = Math.min(window.innerHeight - 230, Math.max(12, editingXfmr.y - 20));
        return (
          <div
            style={{
              position: 'fixed',
              left,
              top,
              zIndex: 1200,
              width: 244,
              background: 'linear-gradient(180deg, #1e293b 0%, #0f172a 100%)',
              border: '1.5px solid #475569',
              borderRadius: 10,
              boxShadow: '0 16px 36px rgba(2, 6, 23, 0.72)',
              padding: '10px 12px',
              color: '#e2e8f0',
              fontFamily: 'var(--font-mono)',
            }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24', letterSpacing: '0.06em' }}>
                TRANSFORMER (N1:N2)
              </span>
              <button
                type="button"
                onClick={() => setEditingXfmr(null)}
                style={{
                  background: '#334155',
                  color: '#cbd5e1',
                  border: '1px solid #475569',
                  borderRadius: 4,
                  width: 20,
                  height: 20,
                  cursor: 'pointer',
                  fontSize: 11,
                  lineHeight: '18px',
                  padding: 0,
                }}
              >
                ×
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 10, color: '#94a3b8' }}>
                N1 (Primary)
                <input
                  type="text"
                  inputMode="numeric"
                  value={editingXfmr.n1Text}
                  onKeyDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 5);
                    setEditingXfmr((prev) => (prev ? { ...prev, n1Text: digits } : prev));
                    if (digits.length > 0 && Number(digits) >= 1) {
                      handleUpdateXfmrTurns(comp.id, Number(digits), n2);
                    }
                  }}
                  onBlur={() => {
                    const clamped = Math.max(1, Math.min(10000, Number(editingXfmr.n1Text) || 1));
                    handleUpdateXfmrTurns(comp.id, clamped, n2);
                    setEditingXfmr((prev) => (prev ? { ...prev, n1Text: String(clamped) } : prev));
                  }}
                  style={{
                    background: '#020617',
                    color: '#f8fafc',
                    border: '1px solid #334155',
                    borderRadius: 5,
                    padding: '4px 6px',
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    width: '100%',
                    boxSizing: 'border-box',
                  }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 10, color: '#94a3b8' }}>
                N2 (Secondary)
                <input
                  type="text"
                  inputMode="numeric"
                  value={editingXfmr.n2Text}
                  onKeyDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 5);
                    setEditingXfmr((prev) => (prev ? { ...prev, n2Text: digits } : prev));
                    if (digits.length > 0 && Number(digits) >= 1) {
                      handleUpdateXfmrTurns(comp.id, n1, Number(digits));
                    }
                  }}
                  onBlur={() => {
                    const clamped = Math.max(1, Math.min(10000, Number(editingXfmr.n2Text) || 1));
                    handleUpdateXfmrTurns(comp.id, n1, clamped);
                    setEditingXfmr((prev) => (prev ? { ...prev, n2Text: String(clamped) } : prev));
                  }}
                  style={{
                    background: '#020617',
                    color: '#f8fafc',
                    border: '1px solid #334155',
                    borderRadius: 5,
                    padding: '4px 6px',
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    width: '100%',
                    boxSizing: 'border-box',
                  }}
                />
              </label>
            </div>

            <div style={{ fontSize: 10, color: '#38bdf8', marginBottom: 8 }}>
              Gain V2/V1 = {ratio.toFixed(3)}× ({n1}:{n2})
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
              {[
                [100, 100],
                [100, 200],
                [200, 100],
                [100, 500],
                [500, 100],
                [100, 1000],
              ].map(([pn1, pn2]) => (
                <button
                  key={`${pn1}:${pn2}`}
                  type="button"
                  onClick={() => {
                    handleUpdateXfmrTurns(comp.id, pn1, pn2);
                    setEditingXfmr((prev) =>
                      prev ? { ...prev, n1Text: String(pn1), n2Text: String(pn2) } : prev
                    );
                  }}
                  style={{
                    background: n1 === pn1 && n2 === pn2 ? '#0284c7' : '#1e293b',
                    color: '#e2e8f0',
                    border: '1px solid #475569',
                    borderRadius: 4,
                    padding: '2px 6px',
                    fontSize: 10,
                    cursor: 'pointer',
                  }}
                >
                  {pn1 / 100}:{pn2 / 100}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleRemoveComponent(comp.id)}
              style={{
                width: '100%',
                background: '#7f1d1d',
                color: '#fecaca',
                border: '1px solid #991b1b',
                borderRadius: 5,
                padding: '5px 8px',
                fontSize: 10,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Remove Transformer
            </button>
          </div>
        );
      })()}

      <DragOverlay dropAnimation={null}>
        {dndDraggingDefId && getAnalogComponentDef(dndDraggingDefId) ? (
          <AnalogComponentDragPreview
            def={getAnalogComponentDef(dndDraggingDefId)!}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export default AnalogTrainerPage;
