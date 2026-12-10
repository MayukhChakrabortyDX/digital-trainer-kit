import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { Breadboard } from '../components/Breadboard';
import { ConvertToIcModal } from '../components/ConvertToIcModal';
import { InputColumn, OutputColumn } from '../components/IoPanel';
import { BottomClockBar, TopPowerBar } from '../components/PowerAndClockPanel';
import { QuickIcDock } from '../components/QuickIcDock';
import { WireLayer } from '../components/WireLayer';
import { getIcDefinition } from '../data/ics';
import {
  loadPersistentSession,
  savePersistentSession,
} from '../engine/sessionDb';
import {
  loadCustomIcBlueprints,
  registerCustomIcs,
  saveCustomIcBlueprints,
} from '../engine/customIc';
import {
  BREADBOARD_COLS,
  clientXToBreadboardCol,
  normalizeNodeId,
  runSimulation,
} from '../engine/simulator';
import '../styles/trainer.css';
import type {
  ClockMode,
  CustomIcBlueprint,
  JumperWire,
  PlacedIc,
  SimulationResult,
} from '../types/trainer';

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

const MAX_HISTORY_STATES = 50;
const SESSION_HISTORY_KEY = 'dtk-history-v1';

interface BoardSnapshot {
  placedIcs: PlacedIc[];
  wires: JumperWire[];
  inputSwitches: boolean[];
}

interface StoredHistory {
  undo: BoardSnapshot[];
  redo: BoardSnapshot[];
}

function readSessionHistory(): StoredHistory {
  if (typeof sessionStorage === 'undefined') return { undo: [], redo: [] };
  try {
    const raw = sessionStorage.getItem(SESSION_HISTORY_KEY);
    if (!raw) return { undo: [], redo: [] };
    const parsed = JSON.parse(raw) as Partial<StoredHistory>;
    return {
      undo: Array.isArray(parsed.undo) ? parsed.undo.slice(-MAX_HISTORY_STATES) : [],
      redo: Array.isArray(parsed.redo) ? parsed.redo.slice(-MAX_HISTORY_STATES) : [],
    };
  } catch {
    return { undo: [], redo: [] };
  }
}

function writeSessionHistory(h: StoredHistory): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(
      SESSION_HISTORY_KEY,
      JSON.stringify({
        undo: h.undo.slice(-MAX_HISTORY_STATES),
        redo: h.redo.slice(-MAX_HISTORY_STATES),
      })
    );
  } catch {
    // Ignore sessionStorage quota errors
  }
}

function snapshotsEqual(a: BoardSnapshot, b: BoardSnapshot): boolean {
  return (
    a.placedIcs.length === b.placedIcs.length &&
    a.wires.length === b.wires.length &&
    JSON.stringify(a) === JSON.stringify(b)
  );
}

export function IcTrainerPage() {
  const [powerOn, setPowerOn] = useState<boolean>(true);
  const [inputSwitches, setInputSwitches] = useState<boolean[]>(() =>
    Array(14).fill(false)
  );
  const [clockMode, setClockMode] = useState<ClockMode>('MANUAL');
  const [clockHigh, setClockHigh] = useState<boolean>(false);

  const [placedIcs, setPlacedIcs] = useState<PlacedIc[]>([]);
  const [wires, setWires] = useState<JumperWire[]>([]);

  const historyRef = useRef<StoredHistory>(readSessionHistory());
  const [historyCounts, setHistoryCounts] = useState<{
    undo: number;
    redo: number;
  }>(() => {
    const initial = readSessionHistory();
    return {
      undo: initial.undo.length,
      redo: initial.redo.length,
    };
  });
  const prevSnapshotRef = useRef<BoardSnapshot>({
    placedIcs: [],
    wires: [],
    inputSwitches: Array(14).fill(false),
  });
  const isRestoringHistoryRef = useRef<boolean>(false);
  const dbHydratedRef = useRef<boolean>(false);
  const [customIcs, setCustomIcs] = useState<CustomIcBlueprint[]>(() => {
    const loaded = loadCustomIcBlueprints();
    registerCustomIcs(loaded);
    return loaded;
  });
  const [convertModalOpen, setConvertModalOpen] = useState<boolean>(false);
  const [convertModalKey, setConvertModalKey] = useState<number>(0);

  const [wireColor, setWireColor] = useState<string>('#3b82f6');
  const [wireStart, setWireStart] = useState<string | null>(null);
  const [shiftHeld, setShiftHeld] = useState<boolean>(false);

  const [selectedIcId, setSelectedIcId] = useState<string | null>(null);
  const [placingIcId, setPlacingIcId] = useState<string | null>(null);
  const [dndDraggingIcId, setDndDraggingIcId] = useState<string | null>(null);
  const [movingIc, setMovingIc] = useState<{
    id: string;
    icId: string;
    origBoard: 1 | 2;
    origCol: number;
    grabOffsetCols: number;
    targetBoard: 1 | 2;
    targetCol: number;
    moved: boolean;
  } | null>(null);

  const benchRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customIcFileInputRef = useRef<HTMLInputElement | null>(null);
  const internalStatesRef = useRef<Record<string, Record<string, number>>>({});
  const wireDragJustStartedRef = useRef<boolean>(false);
  const [rearrangingWire, setRearrangingWire] = useState<JumperWire | null>(null);
  const [activeBank, setActiveBank] = useState<string>('74xx');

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

  // Track board mutations into Undo / Redo history (max 50 states in sessionStorage)
  useEffect(() => {
    const prev = prevSnapshotRef.current;
    const curr: BoardSnapshot = { placedIcs, wires, inputSwitches };
    if (isRestoringHistoryRef.current) {
      isRestoringHistoryRef.current = false;
      prevSnapshotRef.current = curr;
      return;
    }
    if (snapshotsEqual(prev, curr)) {
      return;
    }
    const nextUndo = [...historyRef.current.undo, prev].slice(-MAX_HISTORY_STATES);
    historyRef.current = { undo: nextUndo, redo: [] };
    writeSessionHistory(historyRef.current);
    setHistoryCounts({ undo: nextUndo.length, redo: 0 });
    prevSnapshotRef.current = curr;
  }, [placedIcs, wires, inputSwitches]);

  // Hydrate single persistent state from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    loadPersistentSession().then((snap) => {
      if (cancelled) return;
      if (snap) {
        isRestoringHistoryRef.current = true;
        const restoredInputs = Array.isArray(snap.inputSwitches)
          ? snap.inputSwitches.slice(0, 14)
          : Array(14).fill(false);
        const restoredIcs = Array.isArray(snap.placedIcs) ? snap.placedIcs : [];
        const restoredWires = Array.isArray(snap.wires) ? snap.wires : [];
        prevSnapshotRef.current = {
          placedIcs: restoredIcs,
          wires: restoredWires,
          inputSwitches: restoredInputs,
        };
        setPowerOn(Boolean(snap.powerOn));
        if (
          snap.clockMode === 'MANUAL' ||
          snap.clockMode === '1HZ' ||
          snap.clockMode === '2HZ' ||
          snap.clockMode === '5HZ'
        ) {
          setClockMode(snap.clockMode);
        }
        setInputSwitches(restoredInputs);
        setPlacedIcs(restoredIcs);
        setWires(restoredWires);
      }
      dbHydratedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Continuously save the single persistent state to IndexedDB
  useEffect(() => {
    if (!dbHydratedRef.current) return;
    void savePersistentSession({
      powerOn,
      clockMode,
      inputSwitches,
      placedIcs,
      wires,
    });
  }, [powerOn, clockMode, inputSwitches, placedIcs, wires]);

  const handleUndo = useCallback(() => {
    const h = historyRef.current;
    if (h.undo.length === 0) return;
    const target = h.undo[h.undo.length - 1];
    const current = prevSnapshotRef.current;
    const nextUndo = h.undo.slice(0, -1);
    const nextRedo = [...h.redo, current].slice(-MAX_HISTORY_STATES);
    historyRef.current = { undo: nextUndo, redo: nextRedo };
    writeSessionHistory(historyRef.current);
    setHistoryCounts({ undo: nextUndo.length, redo: nextRedo.length });

    isRestoringHistoryRef.current = true;
    prevSnapshotRef.current = target;
    setPlacedIcs(target.placedIcs);
    setWires(target.wires);
    setInputSwitches(target.inputSwitches);
    setWireStart(null);
    setSelectedIcId(null);
  }, []);

  const handleRedo = useCallback(() => {
    const h = historyRef.current;
    if (h.redo.length === 0) return;
    const target = h.redo[h.redo.length - 1];
    const current = prevSnapshotRef.current;
    const nextRedo = h.redo.slice(0, -1);
    const nextUndo = [...h.undo, current].slice(-MAX_HISTORY_STATES);
    historyRef.current = { undo: nextUndo, redo: nextRedo };
    writeSessionHistory(historyRef.current);
    setHistoryCounts({ undo: nextUndo.length, redo: nextRedo.length });

    isRestoringHistoryRef.current = true;
    prevSnapshotRef.current = target;
    setPlacedIcs(target.placedIcs);
    setWires(target.wires);
    setInputSwitches(target.inputSwitches);
    setWireStart(null);
    setSelectedIcId(null);
  }, []);

  const handleSaveSession = useCallback(() => {
    void savePersistentSession({
      powerOn,
      clockMode,
      inputSwitches,
      placedIcs,
      wires,
    });
  }, [powerOn, clockMode, inputSwitches, placedIcs, wires]);

  const handleLoadSession = useCallback(() => {
    void loadPersistentSession().then((snap) => {
      if (!snap) return;
      setPowerOn(Boolean(snap.powerOn));
      if (
        snap.clockMode === 'MANUAL' ||
        snap.clockMode === '1HZ' ||
        snap.clockMode === '2HZ' ||
        snap.clockMode === '5HZ'
      ) {
        setClockMode(snap.clockMode);
      }
      setInputSwitches(
        Array.isArray(snap.inputSwitches)
          ? snap.inputSwitches.slice(0, 14)
          : Array(14).fill(false)
      );
      setPlacedIcs(Array.isArray(snap.placedIcs) ? snap.placedIcs : []);
      setWires(Array.isArray(snap.wires) ? snap.wires : []);
      setWireStart(null);
      setSelectedIcId(null);
    });
  }, []);

  const handleClearBoard = useCallback(() => {
    setPlacedIcs([]);
    setWires([]);
    setWireStart(null);
    setPlacingIcId(null);
    setSelectedIcId(null);
  }, []);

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
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === 'z'
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === 'y'
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleRedo();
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
  }, [selectedIcId, rearrangingWire, handleUndo, handleRedo]);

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

  const handleDeleteWire = useCallback((id: string) => {
    setWires((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const handleSaveCircuit = useCallback(() => {
    const payload = {
      version: 1,
      placedIcs,
      wires,
      inputSwitches,
      clockMode,
    };
    const json = JSON.stringify(payload, null, 2);
    try {
      localStorage.setItem('dt241-saved-circuit', json);
    } catch {
      // Ignore storage quota errors
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dt241-circuit.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [placedIcs, wires, inputSwitches, clockMode]);

  const handleTriggerLoad = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (Array.isArray(data.placedIcs)) setPlacedIcs(data.placedIcs);
        if (Array.isArray(data.wires)) setWires(data.wires);
        if (Array.isArray(data.inputSwitches)) {
          setInputSwitches(
            Array.from({ length: 14 }, (_, i) => Boolean(data.inputSwitches[i]))
          );
        }
        if (
          data.clockMode === 'MANUAL' ||
          data.clockMode === '1HZ' ||
          data.clockMode === '2HZ' ||
          data.clockMode === '5HZ'
        ) {
          setClockMode(data.clockMode);
        }
        internalStatesRef.current = {};
        setWireStart(null);
        setSelectedIcId(null);
      } catch {
        // Ignore malformed JSON files
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const canPlaceAt = useCallback(
    (
      icId: string,
      startCol: number,
      board: 1 | 2,
      ignoreId?: string
    ): boolean => {
      const def = getIcDefinition(icId);
      if (!def) return false;
      const span = def.pinCount / 2;
      if (startCol < 1 || startCol + span - 1 > BREADBOARD_COLS) return false;
      for (const ic of placedIcs) {
        if (ic.id === ignoreId || (ic.board ?? 1) !== board) continue;
        const other = getIcDefinition(ic.icId);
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

  const handleMoveIc = useCallback((id: string, newStartCol: number, board: 1 | 2) => {
    const ic = placedIcs.find((x) => x.id === id);
    if (!ic || !canPlaceAt(ic.icId, newStartCol, board, id)) return;
    setPlacedIcs((prev) =>
      prev.map((x) =>
        x.id === id ? { ...x, startCol: newStartCol, board } : x
      )
    );
  }, [placedIcs, canPlaceAt]);

  const handleStartMoveIc = useCallback((ic: PlacedIc, grabOffsetCols: number) => {
    const board = ic.board ?? 1;
    setMovingIc({
      id: ic.id,
      icId: ic.icId,
      origBoard: board,
      origCol: ic.startCol,
      grabOffsetCols,
      targetBoard: board,
      targetCol: ic.startCol,
      moved: false,
    });
  }, []);

  // Cross-breadboard IC drag & drop
  useEffect(() => {
    if (!movingIc) return;
    const def = getIcDefinition(movingIc.icId);
    if (!def) return;

    const onMove = (e: PointerEvent) => {
      const svgEl = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('svg[data-board]') as SVGSVGElement | null;
      if (!svgEl) return;
      const b = svgEl.getAttribute('data-board') === '2' ? 2 : 1;
      const col = clientXToBreadboardCol(
        svgEl,
        e.clientX,
        def.pinCount,
        movingIc.grabOffsetCols
      );
      setMovingIc((prev) =>
        prev
          ? {
              ...prev,
              targetBoard: b,
              targetCol: col,
              moved:
                prev.moved || b !== prev.origBoard || col !== prev.origCol,
            }
          : null
      );
    };

    const onUp = () => {
      if (movingIc.moved) {
        handleMoveIc(movingIc.id, movingIc.targetCol, movingIc.targetBoard);
      } else {
        setSelectedIcId((prev) => (prev === movingIc.id ? null : movingIc.id));
      }
      setMovingIc(null);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [movingIc, handleMoveIc]);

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
    const def = getIcDefinition(icId);
    if (!svgEl || !def) return;

    const activator = event.activatorEvent as PointerEvent;
    const dropClientX = activator.clientX + event.delta.x;
    const centerOffset = Math.floor(def.pinCount / 4);
    const col = clientXToBreadboardCol(svgEl, dropClientX, def.pinCount, centerOffset);
    if (canPlaceAt(icId, col, board)) {
      handlePlaceIc(icId, col, board);
    }
  };

  const existingSeries = useMemo(() => {
    const set = new Set<string>();
    for (const bp of customIcs) {
      set.add((bp.series || 'C-AA-XXXX').toUpperCase());
    }
    return Array.from(set);
  }, [customIcs]);

  const banks = useMemo(
    () =>
      existingSeries.length > 0
        ? ['74xx', ...existingSeries]
        : ['74xx', 'C-AA-XXXX'],
    [existingSeries]
  );

  const handleTurnKnob = useCallback(() => {
    setActiveBank((prev) => {
      const idx = banks.indexOf(prev);
      return banks[(idx + 1) % banks.length];
    });
  }, [banks]);

  const handleCreateCustomIc = useCallback((blueprint: CustomIcBlueprint) => {
    setCustomIcs((prev) => {
      const next = [...prev, blueprint];
      registerCustomIcs(next);
      saveCustomIcBlueprints(next);
      return next;
    });
    setActiveBank((blueprint.series || 'C01-XX').toUpperCase());
  }, []);

  const handleDeleteCustomIc = useCallback((id: string) => {
    setCustomIcs((prev) => {
      const next = prev.filter((bp) => bp.id !== id);
      registerCustomIcs(next);
      saveCustomIcBlueprints(next);
      return next;
    });
    setPlacedIcs((prev) => prev.filter((ic) => ic.icId !== id));
  }, []);

  const handleSaveCustomIc = useCallback((bp: CustomIcBlueprint) => {
    const json = JSON.stringify(bp, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${bp.name.toLowerCase()}.ic.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleSaveSeries = useCallback(
    (seriesName: string) => {
      const matching = customIcs.filter(
        (bp) => (bp.series || 'C01-XX').toUpperCase() === seriesName
      );
      if (matching.length === 0) return;
      const payload = {
        version: 1,
        series: seriesName,
        ics: matching,
      };
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${seriesName.toLowerCase()}.series.json`;
      a.click();
      URL.revokeObjectURL(url);
    },
    [customIcs]
  );

  const handleTriggerCustomLoad = useCallback(() => {
    customIcFileInputRef.current?.click();
  }, []);

  const handleCustomIcFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        let imported: CustomIcBlueprint[] = [];
        let targetSeries = 'C01-XX';

        if (Array.isArray(parsed.ics) && typeof parsed.series === 'string') {
          targetSeries = parsed.series.toUpperCase();
          imported = (parsed.ics as CustomIcBlueprint[]).map((bp) => ({
            ...bp,
            series: (bp.series || targetSeries).toUpperCase(),
          }));
        } else if (parsed && typeof parsed.name === 'string' && parsed.pinBindings) {
          targetSeries = (parsed.series || 'C01-XX').toUpperCase();
          imported = [{ ...parsed, series: targetSeries }];
        }

        if (imported.length > 0) {
          setCustomIcs((prev) => {
            const byId = new Map(prev.map((x) => [x.id, x]));
            for (const item of imported) {
              byId.set(item.id, item);
            }
            const next = Array.from(byId.values());
            registerCustomIcs(next);
            saveCustomIcBlueprints(next);
            return next;
          });
          setActiveBank(targetSeries);
        }
      } catch {
        // Ignore malformed JSON
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const connectedSockets = useMemo(() => {
    const set = new Set<string>();
    for (const w of wires) {
      set.add(normalizeNodeId(w.from));
      set.add(normalizeNodeId(w.to));
    }
    return set;
  }, [wires]);

  const movingPreview = useMemo(
    () =>
      movingIc
        ? {
            id: movingIc.id,
            icId: movingIc.icId,
            board: movingIc.targetBoard,
            startCol: movingIc.targetCol,
            moved: movingIc.moved,
          }
        : null,
    [movingIc]
  );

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
            onOpenConvertToIc={() => {
              setConvertModalKey((k) => k + 1);
              setConvertModalOpen(true);
            }}
            onSaveCircuit={handleSaveCircuit}
            onLoadCircuit={handleTriggerLoad}
            onSaveSession={handleSaveSession}
            onLoadSession={handleLoadSession}
            onClearWires={() => {
              setWires([]);
              setWireStart(null);
            }}
            onClearBoard={handleClearBoard}
            canUndo={historyCounts.undo > 0}
            canRedo={historyCounts.redo > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <input
            ref={customIcFileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleCustomIcFileChange}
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
              connectedSockets={connectedSockets}
              wireStart={wireStart}
            />

            <div className="dt-center-bay">
              <div className="dt-stacked-breadboards">
                <Breadboard
                  board={1}
                  placedIcs={placedIcs}
                  selectedIcId={selectedIcId}
                  placingIcId={placingIcId}
                  onPlaceIc={handlePlaceIc}
                  onStartMoveIc={handleStartMoveIc}
                  movingPreview={movingPreview}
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
                  placingIcId={placingIcId}
                  onPlaceIc={handlePlaceIc}
                  onStartMoveIc={handleStartMoveIc}
                  movingPreview={movingPreview}
                  onRemoveIc={handleRemoveIc}
                  dndDraggingIcId={dndDraggingIcId}
                  wireStart={wireStart}
                  simulation={simulation}
                  powerOn={powerOn}
                />
              </div>

              <div className="dt-bb-caption">SOLDERLESS BREADBOARDS</div>

              <QuickIcDock
                activeBank={activeBank}
                banks={banks}
                onTurnKnob={handleTurnKnob}
                onLoadCustomFile={handleTriggerCustomLoad}
                onSaveSeries={handleSaveSeries}
                placingIcId={placingIcId}
                onSelectForPlace={(icId) => {
                  setWireStart(null);
                  setPlacingIcId((prev) => (prev === icId ? null : icId));
                }}
                customIcs={customIcs}
                onSaveCustomIc={handleSaveCustomIc}
                onDeleteCustomIc={handleDeleteCustomIc}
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
        {dndDraggingIcId && getIcDefinition(dndDraggingIcId) ? (
          <div className="dnd-ic-overlay">
            <span className="dock-ic-notch" />
            <span>{getIcDefinition(dndDraggingIcId)?.name}</span>
          </div>
        ) : null}
      </DragOverlay>

      {convertModalOpen && (
        <ConvertToIcModal
          key={convertModalKey}
          isOpen={convertModalOpen}
          onClose={() => setConvertModalOpen(false)}
          placedIcs={placedIcs}
          wires={wires}
          existingSeries={existingSeries}
          onCreateCustomIc={handleCreateCustomIc}
        />
      )}
    </DndContext>
  );
}

export default IcTrainerPage;
