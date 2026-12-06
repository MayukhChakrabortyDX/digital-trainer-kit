import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { Breadboard } from './components/Breadboard';
import { InputColumn, OutputColumn } from './components/IoPanel';
import { BottomClockBar, TopPowerBar } from './components/PowerAndClockPanel';
import { QuickIcDock } from './components/QuickIcDock';
import { WireLayer } from './components/WireLayer';
import { IC_MAP } from './data/ics';
import {
  BREADBOARD_COLS,
  clientXToBreadboardCol,
  runSimulation,
} from './engine/simulator';
import './styles/trainer.css';
import type {
  ClockMode,
  JumperWire,
  PlacedIc,
  SimulationResult,
} from './types/trainer';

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

export function App() {
  const [powerOn, setPowerOn] = useState<boolean>(true);
  const [inputSwitches, setInputSwitches] = useState<boolean[]>(() =>
    Array(14).fill(false)
  );
  const [clockMode, setClockMode] = useState<ClockMode>('MANUAL');
  const [clockHigh, setClockHigh] = useState<boolean>(false);

  const [placedIcs, setPlacedIcs] = useState<PlacedIc[]>([]);
  const [wires, setWires] = useState<JumperWire[]>([]);

  const [wireColor, setWireColor] = useState<string>('#3b82f6');
  const [wireStart, setWireStart] = useState<string | null>(null);
  const [shiftHeld, setShiftHeld] = useState<boolean>(false);

  const [selectedIcId, setSelectedIcId] = useState<string | null>(null);
  const [placingIcId, setPlacingIcId] = useState<string | null>(null);
  const [dndDraggingIcId, setDndDraggingIcId] = useState<string | null>(null);

  const benchRef = useRef<HTMLDivElement | null>(null);
  const internalStatesRef = useRef<Record<string, Record<string, number>>>({});
  const wireDragJustStartedRef = useRef<boolean>(false);
  const [rearrangingWire, setRearrangingWire] = useState<JumperWire | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const [simulation, setSimulation] = useState<SimulationResult>(() =>
    runSimulation({
      powerOn: true,
      inputSwitches: Array(14).fill(false),
      clockHigh: false,
      placedIcs: [],
      wires: [],
      prevInternalStates: {},
    })
  );

  // Automatic clock oscillator
  useEffect(() => {
    if (!powerOn || clockMode === 'MANUAL') return;
    const halfPeriodMs =
      clockMode === '1HZ' ? 500 : clockMode === '2HZ' ? 250 : 100;
    const timer = window.setInterval(() => {
      setClockHigh((prev) => !prev);
    }, halfPeriodMs);
    return () => window.clearInterval(timer);
  }, [powerOn, clockMode]);

  // Run digital logic simulation
  useEffect(() => {
    if (!powerOn) {
      internalStatesRef.current = {};
    }
    const result = runSimulation({
      powerOn,
      inputSwitches,
      clockHigh,
      placedIcs,
      wires,
      prevInternalStates: internalStatesRef.current,
    });
    internalStatesRef.current = result.icInternalStates;
    setSimulation(result);
  }, [powerOn, inputSwitches, clockHigh, placedIcs, wires]);

  // Keyboard shortcuts & Shift-key wiring mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setShiftHeld(true);
      } else if (e.key === 'Escape') {
        if (rearrangingWire) {
          setWires((prev) => [...prev, rearrangingWire]);
          setRearrangingWire(null);
        }
        setWireStart(null);
        setPlacingIcId(null);
        setSelectedIcId(null);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedIcId
      ) {
        setPlacedIcs((prev) => prev.filter((ic) => ic.id !== selectedIcId));
        setSelectedIcId(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setShiftHeld(false);
      }
    };
    const onBlur = () => setShiftHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [selectedIcId, rearrangingWire]);

  const addWire = useCallback(
    (from: string, to: string) => {
      if (from === to) {
        if (rearrangingWire) {
          setWires((prev) => [...prev, rearrangingWire]);
          setRearrangingWire(null);
        }
        return;
      }
      const newWire: JumperWire = {
        id: rearrangingWire?.id ?? `w-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        from,
        to,
        color: rearrangingWire?.color ?? wireColor,
      };
      setWires((prev) => [...prev, newWire]);
      setRearrangingWire(null);
    },
    [wireColor, rearrangingWire]
  );

  const handlePickupWireEnd = useCallback((
    wire: JumperWire,
    end: 'from' | 'to',
  ) => {
    const fixedNode = end === 'from' ? wire.to : wire.from;
    setWires((prev) => prev.filter((w) => w.id !== wire.id));
    setRearrangingWire(wire);
    setWireStart(fixedNode);
    wireDragJustStartedRef.current = true;
  }, []);

  useEffect(() => {
    if (!wireStart) return;
    const handleWindowPointerUp = (e: PointerEvent) => {
      const el = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-node-id]') as HTMLElement | SVGElement | null;
      const targetNode = el?.getAttribute('data-node-id');

      if (targetNode && targetNode !== wireStart) {
        addWire(wireStart, targetNode);
        setWireStart(null);
        wireDragJustStartedRef.current = false;
        return;
      }

      if (wireDragJustStartedRef.current) {
        wireDragJustStartedRef.current = false;
      }
    };

    window.addEventListener('pointerup', handleWindowPointerUp);
    return () => window.removeEventListener('pointerup', handleWindowPointerUp);
  }, [wireStart, addWire]);

  const handleBenchPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || placingIcId || dndDraggingIcId) return;
    if (e.shiftKey !== shiftHeld) setShiftHeld(e.shiftKey);

    const nodeEl = (e.target as HTMLElement).closest(
      '[data-node-id]'
    ) as HTMLElement | SVGElement | null;
    const nodeId = nodeEl?.getAttribute('data-node-id');
    if (!nodeId) return;

    e.stopPropagation();
    if (!wireStart) {
      setWireStart(nodeId);
      wireDragJustStartedRef.current = true;
    } else if (wireStart === nodeId) {
      setWireStart(null);
      wireDragJustStartedRef.current = false;
    } else {
      addWire(wireStart, nodeId);
      setWireStart(null);
      wireDragJustStartedRef.current = false;
    }
  };

  const handleDeleteWire = (id: string) => {
    setWires((prev) => prev.filter((w) => w.id !== id));
  };

  const canPlaceAt = useCallback(
    (
      icId: string,
      startCol: number,
      board: 1 | 2,
      ignoreId?: string
    ): boolean => {
      const def = IC_MAP[icId];
      if (!def) return false;
      const span = def.pinCount / 2;
      if (startCol < 1 || startCol + span - 1 > BREADBOARD_COLS) return false;
      for (const ic of placedIcs) {
        if (ic.id === ignoreId || (ic.board ?? 1) !== board) continue;
        const other = IC_MAP[ic.icId];
        if (!other) continue;
        const otherSpan = other.pinCount / 2;
        if (
          startCol <= ic.startCol + otherSpan - 1 &&
          ic.startCol <= startCol + span - 1
        ) {
          return false;
        }
      }
      return true;
    },
    [placedIcs]
  );

  const handlePlaceIc = (icId: string, startCol: number, board: 1 | 2) => {
    if (!canPlaceAt(icId, startCol, board)) return;
    const newIc: PlacedIc = {
      id: `ic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      icId,
      board,
      startCol,
    };
    setPlacedIcs((prev) => [...prev, newIc]);
    setPlacingIcId(null);
    setSelectedIcId(newIc.id);
  };

  const handleMoveIc = (id: string, newStartCol: number, board: 1 | 2) => {
    const ic = placedIcs.find((x) => x.id === id);
    if (!ic || !canPlaceAt(ic.icId, newStartCol, board, id)) return;
    setPlacedIcs((prev) =>
      prev.map((x) =>
        x.id === id ? { ...x, startCol: newStartCol, board } : x
      )
    );
  };

  const handleRemoveIc = (id: string) => {
    setPlacedIcs((prev) => prev.filter((ic) => ic.id !== id));
    if (selectedIcId === id) setSelectedIcId(null);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const icId = event.active.data.current?.icId as string | undefined;
    if (icId) {
      setDndDraggingIcId(icId);
      setPlacingIcId(null);
      setWireStart(null);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const icId = event.active.data.current?.icId as string | undefined;
    setDndDraggingIcId(null);
    const overId = event.over?.id;
    if (
      !icId ||
      (overId !== 'breadboard-ravine-1' && overId !== 'breadboard-ravine-2')
    ) {
      return;
    }

    const board: 1 | 2 = overId === 'breadboard-ravine-2' ? 2 : 1;
    const svgEl = benchRef.current?.querySelector(
      `svg[data-board="${board}"]`
    ) as SVGSVGElement | null;
    const def = IC_MAP[icId];
    if (!svgEl || !def) return;

    const activator = event.activatorEvent as PointerEvent;
    const dropClientX = activator.clientX + event.delta.x;
    const centerOffset = Math.floor(def.pinCount / 4);
    const col = clientXToBreadboardCol(svgEl, dropClientX, def.pinCount, centerOffset);
    if (canPlaceAt(icId, col, board)) {
      handlePlaceIc(icId, col, board);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDndDraggingIcId(null)}
    >
      <div className="trainer-app">
        <div
          ref={benchRef}
          className="trainer-chassis dt241-chassis"
          onPointerDown={handleBenchPointerDown}
          onContextMenu={(e) => {
            if (wireStart) {
              e.preventDefault();
              if (rearrangingWire) {
                setWires((prev) => [...prev, rearrangingWire]);
                setRearrangingWire(null);
              }
              setWireStart(null);
            }
          }}
        >
          <span className="chassis-screw tl" />
          <span className="chassis-screw tr" />
          <span className="chassis-screw bl" />
          <span className="chassis-screw br" />

          {/* Silkscreen Header */}
          <div className="dt-header-row">
            <span className="dt-model-tag">University Institute of Technology</span>
            <span className="dt-main-title">DIGITAL IC TRAINER</span>
          </div>

          {/* Top Power & Supply Sockets Strip */}
          <TopPowerBar
            powerOn={powerOn}
            onTogglePower={() => setPowerOn((p) => !p)}
            nodeStates={simulation.nodeStates}
            wireStart={wireStart}
            wireColors={WIRE_COLORS}
            wireColor={wireColor}
            onChangeWireColor={setWireColor}
            onClearWires={() => {
              setWires([]);
              setWireStart(null);
            }}
          />

          {/* DT-241 3-Column Body: Left Inputs | Center Dual Breadboards | Right Outputs */}
          <div className="dt-body-grid">
            <InputColumn
              powerOn={powerOn}
              inputSwitches={inputSwitches}
              onToggleInput={(idx) =>
                setInputSwitches((prev) =>
                  prev.map((v, i) => (i === idx ? !v : v))
                )
              }
              nodeStates={simulation.nodeStates}
              wireStart={wireStart}
            />

            <div className="dt-center-bay">
              <div className="dt-stacked-breadboards">
                <Breadboard
                  board={1}
                  placedIcs={placedIcs}
                  selectedIcId={selectedIcId}
                  onSelectIc={setSelectedIcId}
                  placingIcId={placingIcId}
                  onPlaceIc={handlePlaceIc}
                  onMoveIc={handleMoveIc}
                  onRemoveIc={handleRemoveIc}
                  dndDraggingIcId={dndDraggingIcId}
                  wireStart={wireStart}
                  simulation={simulation}
                  powerOn={powerOn}
                />
                <Breadboard
                  board={2}
                  placedIcs={placedIcs}
                  selectedIcId={selectedIcId}
                  onSelectIc={setSelectedIcId}
                  placingIcId={placingIcId}
                  onPlaceIc={handlePlaceIc}
                  onMoveIc={handleMoveIc}
                  onRemoveIc={handleRemoveIc}
                  dndDraggingIcId={dndDraggingIcId}
                  wireStart={wireStart}
                  simulation={simulation}
                  powerOn={powerOn}
                />
              </div>

              <div className="dt-bb-caption">SOLDERLESS BREADBOARDS</div>

              <QuickIcDock
                placingIcId={placingIcId}
                onSelectForPlace={(icId) => {
                  setWireStart(null);
                  setPlacingIcId((prev) => (prev === icId ? null : icId));
                }}
              />

              <BottomClockBar
                powerOn={powerOn}
                clockMode={clockMode}
                onChangeClockMode={(m) => {
                  setClockMode(m);
                  if (m === 'MANUAL') setClockHigh(false);
                }}
                clockHigh={clockHigh}
                onManualPulseDown={() => setClockHigh(true)}
                onManualPulseUp={() => setClockHigh(false)}
                nodeStates={simulation.nodeStates}
                wireStart={wireStart}
              />
            </div>

            <OutputColumn
              powerOn={powerOn}
              ledStates={simulation.ledStates}
              nodeStates={simulation.nodeStates}
              wireStart={wireStart}
            />
          </div>

          {/* Jumper Wire SVG Overlay */}
          <WireLayer
            benchRef={benchRef}
            wires={wires}
            wireStart={wireStart}
            isWiringMode={shiftHeld || wireStart !== null}
            activeColor={rearrangingWire?.color ?? wireColor}
            onDeleteWire={handleDeleteWire}
            onPickupWireEnd={handlePickupWireEnd}
          />
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {dndDraggingIcId && IC_MAP[dndDraggingIcId] ? (
          <div className="dnd-ic-overlay">
            <span className="dock-ic-notch" />
            <span>{IC_MAP[dndDraggingIcId].name}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export default App;
