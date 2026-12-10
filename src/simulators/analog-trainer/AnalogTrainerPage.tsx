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
import { AnalogComponentDragPreview } from './components/AnalogComponentGraphic';
import { AnalogComponentTray } from './components/AnalogComponentTray';
import type { AnalogTrayFilter } from './components/AnalogComponentTray';
import { FunctionGeneratorInstrument } from './components/FunctionGeneratorInstrument';
import type { FunctionGeneratorConfig } from './components/FunctionGeneratorInstrument';
import { MultimeterInstrument } from './components/MultimeterInstrument';
import { OscilloscopeInstrument } from './components/OscilloscopeInstrument';
import { PowerSupplyInstrument } from './components/PowerSupplyInstrument';
import type { PowerSupplyConfig } from './components/PowerSupplyInstrument';
import { ProbeCableOverlay } from './components/ProbeCableOverlay';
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
import {
  evaluateMultimeter,
  solveAnalogDcCircuit,
} from './engine/analogSolver';
import type {
  MultimeterMode,
  MultimeterSubMode,
} from './engine/analogSolver';
import { sampleScopeChannel } from './engine/oscilloscopeEngine';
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
  const [ctrlHeld, setCtrlHeld] = useState<boolean>(false);
  const [rearrangingWire, setRearrangingWire] = useState<JumperWire | null>(null);
  const wireDragJustStartedRef = useRef<boolean>(false);

  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [placingDefId, setPlacingDefId] = useState<string | null>(null);
  const [dndDraggingDefId, setDndDraggingDefId] = useState<string | null>(null);
  const [dndGhost, setDndGhost] = useState<{
    board: 1 | 2;
    row: AnalogRow;
    startCol: number;
  } | null>(null);
  const [filter, setFilter] = useState<AnalogTrayFilter>('ALL');

  // Standalone Multimeter State
  const [dmmOpen, setDmmOpen] = useState<boolean>(false);
  const [dmmMode, setDmmMode] = useState<MultimeterMode>('OHM');
  const [dmmSubMode, setDmmSubMode] = useState<MultimeterSubMode>('PRIMARY');
  const [redProbe, setRedProbe] = useState<string | null>(null);
  const [comProbe, setComProbe] = useState<string | null>(null);
  const [probeMoveTick, setProbeMoveTick] = useState<number>(0);
  const [movingProbe, setMovingProbe] = useState<
    | 'red'
    | 'com'
    | 'fg-out'
    | 'fg-gnd'
    | 'osc-ch1'
    | 'osc-ch2'
    | 'osc-gnd'
    | 'psu-ch1-pos'
    | 'psu-ch1-neg'
    | 'psu-ch2-pos'
    | 'psu-ch2-neg'
    | null
  >(null);
  const justDraggedRef = useRef<boolean>(false);

  // Floating Function Generator State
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

  // Standalone Oscilloscope State
  const [oscOpen, setOscOpen] = useState<boolean>(false);
  const [scopePhaseSec, setScopePhaseSec] = useState<number>(0);
  const [scopeConfig, setScopeConfig] = useState<ScopeConfig>({
    running: true,
    timePerDivSec: 250e-6,
    triggerSource: 'CH1',
    triggerLevelV: 0,
    triggerEdge: 'RISING',
    gndHole: null,
    ch1: {
      enabled: true,
      voltsPerDiv: 2,
      offsetDiv: 0,
      coupling: 'DC',
      probeHole: null,
    },
    ch2: {
      enabled: true,
      voltsPerDiv: 2,
      offsetDiv: 0,
      coupling: 'DC',
      probeHole: null,
    },
  });

  // Standalone DC Power Supply State (SPS-3010CII)
  const [psuOpen, setPsuOpen] = useState<boolean>(false);
  const [psuConfig, setPsuConfig] = useState<PowerSupplyConfig>({
    powerOn: true,
    outputOn: false,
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
      if (e.key === 'Shift') setShiftHeld(true);
      if (e.key === 'Control') setCtrlHeld(true);
      if (e.key === 'Escape') {
        if (rearrangingWire) {
          setWires((prev) => [...prev, rearrangingWire]);
          setRearrangingWire(null);
        }
        setWireStart(null);
        setPlacingDefId(null);
        setSelectedCompId(null);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedCompId
      ) {
        setPlacedComponents((prev) =>
          prev.filter((c) => c.id !== selectedCompId)
        );
        setSelectedCompId(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
      if (e.key === 'Control') setCtrlHeld(false);
    };
    const onBlur = () => {
      setShiftHeld(false);
      setCtrlHeld(false);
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
        if (wireStart === 'dmm:red' && nodeId.startsWith('bb')) {
          setRedProbe(nodeId);
        } else if (wireStart === 'dmm:com' && nodeId.startsWith('bb')) {
          setComProbe(nodeId);
        } else if (wireStart === 'fg:out' && nodeId.startsWith('bb')) {
          setFgConfig((prev) => ({ ...prev, outHole: nodeId }));
        } else if (wireStart === 'fg:gnd' && nodeId.startsWith('bb')) {
          setFgConfig((prev) => ({ ...prev, gndHole: nodeId }));
        } else if (wireStart === 'osc:ch1' && nodeId.startsWith('bb')) {
          setScopeConfig((prev) => ({
            ...prev,
            ch1: { ...prev.ch1, probeHole: nodeId },
          }));
        } else if (wireStart === 'osc:ch2' && nodeId.startsWith('bb')) {
          setScopeConfig((prev) => ({
            ...prev,
            ch2: { ...prev.ch2, probeHole: nodeId },
          }));
        } else if (wireStart === 'osc:gnd' && nodeId.startsWith('bb')) {
          setScopeConfig((prev) => ({ ...prev, gndHole: nodeId }));
        } else if (wireStart === 'psu:ch1_pos' && nodeId.startsWith('bb')) {
          setPsuConfig((prev) => ({ ...prev, ch1PosHole: nodeId }));
        } else if (wireStart === 'psu:ch1_neg' && nodeId.startsWith('bb')) {
          setPsuConfig((prev) => ({ ...prev, ch1NegHole: nodeId }));
        } else if (wireStart === 'psu:ch2_pos' && nodeId.startsWith('bb')) {
          setPsuConfig((prev) => ({ ...prev, ch2PosHole: nodeId }));
        } else if (wireStart === 'psu:ch2_neg' && nodeId.startsWith('bb')) {
          setPsuConfig((prev) => ({ ...prev, ch2NegHole: nodeId }));
        } else if (
          wireStart !== nodeId &&
          !nodeId.startsWith('dmm:') &&
          !nodeId.startsWith('fg:') &&
          !nodeId.startsWith('osc:') &&
          !nodeId.startsWith('psu:')
        ) {
          addWire(wireStart, nodeId);
        }
        setWireStart(null);
      }
    },
    [placingDefId, rearrangingWire, wireStart, addWire]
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
      setPlacedComponents((prev) => [...prev, { id, defId, pins }]);
      setSelectedCompId(id);
      setPlacingDefId(null);
    },
    []
  );

  const handleRemoveComponent = useCallback((id: string) => {
    setPlacedComponents((prev) => prev.filter((c) => c.id !== id));
    setSelectedCompId((prev) => (prev === id ? null : prev));
  }, []);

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
      if (movingProbe === 'red') {
        setRedProbe(nextNode);
      } else if (movingProbe === 'com') {
        setComProbe(nextNode);
      } else if (movingProbe === 'fg-out') {
        setFgConfig((prev) => ({ ...prev, outHole: nextNode }));
      } else if (movingProbe === 'fg-gnd') {
        setFgConfig((prev) => ({ ...prev, gndHole: nextNode }));
      } else if (movingProbe === 'osc-ch1') {
        setScopeConfig((prev) => ({
          ...prev,
          ch1: { ...prev.ch1, probeHole: nextNode },
        }));
      } else if (movingProbe === 'osc-ch2') {
        setScopeConfig((prev) => ({
          ...prev,
          ch2: { ...prev.ch2, probeHole: nextNode },
        }));
      } else if (movingProbe === 'osc-gnd') {
        setScopeConfig((prev) => ({ ...prev, gndHole: nextNode }));
      } else if (movingProbe === 'psu-ch1-pos') {
        setPsuConfig((prev) => ({ ...prev, ch1PosHole: nextNode }));
      } else if (movingProbe === 'psu-ch1-neg') {
        setPsuConfig((prev) => ({ ...prev, ch1NegHole: nextNode }));
      } else if (movingProbe === 'psu-ch2-pos') {
        setPsuConfig((prev) => ({ ...prev, ch2PosHole: nextNode }));
      } else {
        setPsuConfig((prev) => ({ ...prev, ch2NegHole: nextNode }));
      }
      setProbeMoveTick((t) => t + 1);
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
  }, [movingProbe]);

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

  const dcSolution = useMemo(
    () =>
      solveAnalogDcCircuit(
        placedComponents,
        wires,
        undefined,
        fgConfig,
        psuConfig
      ),
    [placedComponents, wires, fgConfig, psuConfig]
  );

  const dmmReading = useMemo(
    () =>
      evaluateMultimeter(
        dmmMode,
        redProbe,
        comProbe,
        placedComponents,
        wires,
        dmmSubMode,
        fgConfig,
        psuConfig
      ),
    [dmmMode, dmmSubMode, redProbe, comProbe, placedComponents, wires, fgConfig, psuConfig]
  );

  // Oscilloscope live sweep animation when running
  useEffect(() => {
    if (!oscOpen || !scopeConfig.running) return;
    const timer = window.setInterval(() => {
      setScopePhaseSec((p) => p + scopeConfig.timePerDivSec * 0.15);
    }, 60);
    return () => window.clearInterval(timer);
  }, [oscOpen, scopeConfig.running, scopeConfig.timePerDivSec]);

  const ch1Trace = useMemo(
    () =>
      sampleScopeChannel(
        scopeConfig.ch1,
        scopeConfig.gndHole,
        scopeConfig.timePerDivSec,
        scopePhaseSec,
        placedComponents,
        wires,
        fgConfig
      ),
    [
      scopeConfig.ch1,
      scopeConfig.gndHole,
      scopeConfig.timePerDivSec,
      scopePhaseSec,
      placedComponents,
      wires,
      fgConfig,
    ]
  );

  const ch2Trace = useMemo(
    () =>
      sampleScopeChannel(
        scopeConfig.ch2,
        scopeConfig.gndHole,
        scopeConfig.timePerDivSec,
        scopePhaseSec,
        placedComponents,
        wires,
        fgConfig
      ),
    [
      scopeConfig.ch2,
      scopeConfig.gndHole,
      scopeConfig.timePerDivSec,
      scopePhaseSec,
      placedComponents,
      wires,
      fgConfig,
    ]
  );

  const handleDmmMove = useCallback(() => {
    setProbeMoveTick((t) => t + 1);
  }, []);

  const movingPreview = movingState
    ? {
        id: movingState.id,
        defId: movingState.defId,
        pins: movingState.nextPins,
        moved: movingState.moved,
      }
    : null;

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
                redProbe={redProbe}
                comProbe={comProbe}
                fgOutProbe={fgConfig.outHole}
                fgGndProbe={fgConfig.gndHole}
                oscCh1Probe={scopeConfig.ch1.probeHole}
                oscCh2Probe={scopeConfig.ch2.probeHole}
                oscGndProbe={scopeConfig.gndHole}
                psuCh1PosProbe={psuConfig.ch1PosHole}
                psuCh1NegProbe={psuConfig.ch1NegHole}
                psuCh2PosProbe={psuConfig.ch2PosHole}
                psuCh2NegProbe={psuConfig.ch2NegHole}
                ctrlHeld={ctrlHeld}
                movingPreview={movingPreview}
                onPlaceComponent={handlePlaceComponent}
                onStartMovePin={handleStartMovePin}
                onStartMoveComponent={handleStartMoveComponent}
                onSelectComponent={setSelectedCompId}
                onRemoveComponent={handleRemoveComponent}
                onStartMoveProbe={(p) => setMovingProbe(p)}
                onDetachProbe={(p) => {
                  if (p === 'red') setRedProbe(null);
                  else if (p === 'com') setComProbe(null);
                  else if (p === 'fg-out')
                    setFgConfig((prev) => ({ ...prev, outHole: null }));
                  else if (p === 'fg-gnd')
                    setFgConfig((prev) => ({ ...prev, gndHole: null }));
                  else if (p === 'osc-ch1')
                    setScopeConfig((prev) => ({
                      ...prev,
                      ch1: { ...prev.ch1, probeHole: null },
                    }));
                  else if (p === 'osc-ch2')
                    setScopeConfig((prev) => ({
                      ...prev,
                      ch2: { ...prev.ch2, probeHole: null },
                    }));
                  else if (p === 'osc-gnd')
                    setScopeConfig((prev) => ({ ...prev, gndHole: null }));
                  else if (p === 'psu-ch1-pos')
                    setPsuConfig((prev) => ({ ...prev, ch1PosHole: null }));
                  else if (p === 'psu-ch1-neg')
                    setPsuConfig((prev) => ({ ...prev, ch1NegHole: null }));
                  else if (p === 'psu-ch2-pos')
                    setPsuConfig((prev) => ({ ...prev, ch2PosHole: null }));
                  else setPsuConfig((prev) => ({ ...prev, ch2NegHole: null }));
                }}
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
                redProbe={redProbe}
                comProbe={comProbe}
                fgOutProbe={fgConfig.outHole}
                fgGndProbe={fgConfig.gndHole}
                oscCh1Probe={scopeConfig.ch1.probeHole}
                oscCh2Probe={scopeConfig.ch2.probeHole}
                oscGndProbe={scopeConfig.gndHole}
                psuCh1PosProbe={psuConfig.ch1PosHole}
                psuCh1NegProbe={psuConfig.ch1NegHole}
                psuCh2PosProbe={psuConfig.ch2PosHole}
                psuCh2NegProbe={psuConfig.ch2NegHole}
                ctrlHeld={ctrlHeld}
                movingPreview={movingPreview}
                onPlaceComponent={handlePlaceComponent}
                onStartMovePin={handleStartMovePin}
                onStartMoveComponent={handleStartMoveComponent}
                onSelectComponent={setSelectedCompId}
                onRemoveComponent={handleRemoveComponent}
                onStartMoveProbe={(p) => setMovingProbe(p)}
                onDetachProbe={(p) => {
                  if (p === 'red') setRedProbe(null);
                  else if (p === 'com') setComProbe(null);
                  else if (p === 'fg-out')
                    setFgConfig((prev) => ({ ...prev, outHole: null }));
                  else if (p === 'fg-gnd')
                    setFgConfig((prev) => ({ ...prev, gndHole: null }));
                  else if (p === 'osc-ch1')
                    setScopeConfig((prev) => ({
                      ...prev,
                      ch1: { ...prev.ch1, probeHole: null },
                    }));
                  else if (p === 'osc-ch2')
                    setScopeConfig((prev) => ({
                      ...prev,
                      ch2: { ...prev.ch2, probeHole: null },
                    }));
                  else if (p === 'osc-gnd')
                    setScopeConfig((prev) => ({ ...prev, gndHole: null }));
                  else if (p === 'psu-ch1-pos')
                    setPsuConfig((prev) => ({ ...prev, ch1PosHole: null }));
                  else if (p === 'psu-ch1-neg')
                    setPsuConfig((prev) => ({ ...prev, ch1NegHole: null }));
                  else if (p === 'psu-ch2-pos')
                    setPsuConfig((prev) => ({ ...prev, ch2PosHole: null }));
                  else setPsuConfig((prev) => ({ ...prev, ch2NegHole: null }));
                }}
              />
            </div>

            {/* Right-Side Bench Instruments Toggle Panel */}
            <aside
              className="analog-instruments-dock"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="analog-dock-title">INSTRUMENTS</span>

              <button
                type="button"
                className={`analog-dock-btn ${psuOpen ? 'active' : ''}`}
                onClick={() => setPsuOpen((o) => !o)}
                title="Toggle DC Power Supply (SPS-3010CII)"
              >
                <span className={`analog-dock-led ${psuOpen ? 'on' : ''}`} />
                <span className="analog-dock-text">
                  <strong>DC POWER</strong>
                  <small>SPS-3010CII</small>
                </span>
              </button>

              <button
                type="button"
                className={`analog-dock-btn ${dmmOpen ? 'active' : ''}`}
                onClick={() => setDmmOpen((o) => !o)}
                title="Toggle Digital Multimeter (DMM-350)"
              >
                <span className={`analog-dock-led ${dmmOpen ? 'on' : ''}`} />
                <span className="analog-dock-text">
                  <strong>MULTIMETER</strong>
                  <small>DMM-350</small>
                </span>
              </button>

              <button
                type="button"
                className={`analog-dock-btn ${fgOpen ? 'active' : ''}`}
                onClick={() => setFgOpen((o) => !o)}
                title="Toggle Function Generator (DDS-1005)"
              >
                <span className={`analog-dock-led ${fgOpen ? 'on' : ''}`} />
                <span className="analog-dock-text">
                  <strong>FUNC GEN</strong>
                  <small>DDS-1005</small>
                </span>
              </button>

              <button
                type="button"
                className={`analog-dock-btn ${oscOpen ? 'active' : ''}`}
                onClick={() => setOscOpen((o) => !o)}
                title="Toggle Digital Oscilloscope (DSO-2100)"
              >
                <span className={`analog-dock-led ${oscOpen ? 'on' : ''}`} />
                <span className="analog-dock-text">
                  <strong>OSCILLOSCOPE</strong>
                  <small>DSO-2100</small>
                </span>
              </button>
            </aside>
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
            wireStart={
              wireStart?.startsWith('dmm:') ||
              wireStart?.startsWith('fg:') ||
              wireStart?.startsWith('osc:') ||
              wireStart?.startsWith('psu:')
                ? null
                : wireStart
            }
            isWiringMode={shiftHeld || wireStart !== null}
            activeColor={rearrangingWire?.color ?? wireColor}
            onDeleteWire={handleDeleteWire}
            onPickupWireEnd={handlePickupWireEnd}
          />
        </div>
      </div>

      <FunctionGeneratorInstrument
        isOpen={fgOpen}
        onClose={() => setFgOpen(false)}
        onMove={handleDmmMove}
        config={fgConfig}
        onChange={setFgConfig}
        wireStart={wireStart}
        onStartProbeWire={(jackId) => {
          setPlacingDefId(null);
          setWireStart((prev) => (prev === jackId ? null : jackId));
        }}
        onClearProbes={() => {
          setFgConfig((prev) => ({ ...prev, outHole: null, gndHole: null }));
          if (wireStart === 'fg:out' || wireStart === 'fg:gnd') {
            setWireStart(null);
          }
        }}
      />

      <MultimeterInstrument
        isOpen={dmmOpen}
        onClose={() => setDmmOpen(false)}
        onMove={handleDmmMove}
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
        redProbe={redProbe}
        comProbe={comProbe}
        wireStart={wireStart}
        onStartProbeWire={(jackId) => {
          setPlacingDefId(null);
          setWireStart((prev) => (prev === jackId ? null : jackId));
        }}
        onClearProbes={() => {
          setRedProbe(null);
          setComProbe(null);
          if (wireStart === 'dmm:red' || wireStart === 'dmm:com') {
            setWireStart(null);
          }
        }}
      />

      <OscilloscopeInstrument
        isOpen={oscOpen}
        onClose={() => setOscOpen(false)}
        onMove={handleDmmMove}
        config={scopeConfig}
        onChange={setScopeConfig}
        ch1Trace={ch1Trace}
        ch2Trace={ch2Trace}
        wireStart={wireStart}
        onStartProbeWire={(jackId) => {
          setPlacingDefId(null);
          setWireStart((prev) => (prev === jackId ? null : jackId));
        }}
        onClearProbes={() => {
          setScopeConfig((prev) => ({
            ...prev,
            gndHole: null,
            ch1: { ...prev.ch1, probeHole: null },
            ch2: { ...prev.ch2, probeHole: null },
          }));
          if (wireStart?.startsWith('osc:')) {
            setWireStart(null);
          }
        }}
      />

      <PowerSupplyInstrument
        isOpen={psuOpen}
        onClose={() => setPsuOpen(false)}
        onMove={handleDmmMove}
        config={psuConfig}
        onChange={setPsuConfig}
        ch1LoadAmps={dcSolution.psuCh1Amps ?? 0}
        ch2LoadAmps={dcSolution.psuCh2Amps ?? 0}
        wireStart={wireStart}
        onStartProbeWire={(jackId) => {
          setPlacingDefId(null);
          setWireStart((prev) => (prev === jackId ? null : jackId));
        }}
        onClearProbes={() => {
          setPsuConfig((prev) => ({
            ...prev,
            ch1PosHole: null,
            ch1NegHole: null,
            ch2PosHole: null,
            ch2NegHole: null,
          }));
          if (wireStart?.startsWith('psu:')) {
            setWireStart(null);
          }
        }}
      />

      <ProbeCableOverlay
        dmmOpen={dmmOpen}
        redProbe={redProbe}
        comProbe={comProbe}
        fgOpen={fgOpen}
        fgOutProbe={fgConfig.outHole}
        fgGndProbe={fgConfig.gndHole}
        oscOpen={oscOpen}
        oscCh1Probe={scopeConfig.ch1.probeHole}
        oscCh2Probe={scopeConfig.ch2.probeHole}
        oscGndProbe={scopeConfig.gndHole}
        psuOpen={psuOpen}
        psuCh1PosProbe={psuConfig.ch1PosHole}
        psuCh1NegProbe={psuConfig.ch1NegHole}
        psuCh2PosProbe={psuConfig.ch2PosHole}
        psuCh2NegProbe={psuConfig.ch2NegHole}
        wireStart={wireStart}
        moveTick={probeMoveTick}
      />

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
