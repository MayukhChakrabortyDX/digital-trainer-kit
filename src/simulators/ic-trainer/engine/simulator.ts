import { getIcDefinition } from '../data/ics';
import type {
  JumperWire,
  PlacedIc,
  SignalLevel,
  SimulationResult,
} from '../types/trainer';

export const BREADBOARD_COLS = 50;
export const RAIL_COLS = 40;
export const BB_PITCH = 15.5;
export const BB_LEFT_PAD = 40;
export const BB_SVG_W = 828;
export const BB_SVG_H = 218;

export function clientXToBreadboardCol(
  svgEl: SVGSVGElement,
  clientX: number,
  pinCount: number,
  colOffset = 0
): number {
  const rect = svgEl.getBoundingClientRect();
  const scaleX = BB_SVG_W / rect.width;
  const x = (clientX - rect.left) * scaleX;
  const rawCol = Math.round((x - BB_LEFT_PAD) / BB_PITCH) + 1 - colOffset;
  const span = pinCount / 2;
  return Math.max(1, Math.min(BREADBOARD_COLS - span + 1, rawCol));
}

/** Normalize legacy 'bb:...' to 'bb1:...' */
export function normalizeNodeId(nodeId: string): string {
  if (nodeId.startsWith('bb:')) {
    return 'bb1:' + nodeId.slice(3);
  }
  return nodeId;
}

/**
 * Returns the electrical node group ID for any socket or breadboard hole.
 * Holes in the same 5-hole vertical strip or same power rail share a group ID.
 */
export function getElectricalGroup(rawNodeId: string): string {
  const nodeId = normalizeNodeId(rawNodeId);
  if (nodeId.startsWith('bb1:') || nodeId.startsWith('bb2:')) {
    const [prefix, row, col] = nodeId.split(':');
    const b = prefix === 'bb2:' || prefix === 'bb2' ? '2' : '1';
    if (row === 'top+' || row === 'top-' || row === 'bot+' || row === 'bot-') {
      return `rail${b}:${row}`;
    }
    if (row === 'A' || row === 'B' || row === 'C' || row === 'D' || row === 'E') {
      return `strip${b}:top:${col}`;
    }
    if (row === 'F' || row === 'G' || row === 'H' || row === 'I' || row === 'J') {
      return `strip${b}:bot:${col}`;
    }
  }
  return nodeId;
}

/**
 * Returns the breadboard hole ID (e.g. "bb1:F:10") for a given IC pin (1-indexed).
 * With notch on the left and Pin 1 at bottom-left:
 * - Pins 1..half run left-to-right along the bottom (Row F)
 * - Pins half+1..pinCount run right-to-left along the top (Row E)
 */
export function getIcPinHoleId(
  pin: number,
  pinCount: number,
  startCol: number,
  board: 1 | 2 = 1
): string {
  const half = pinCount / 2;
  if (pin <= half) {
    const col = startCol + (pin - 1);
    return `bb${board}:F:${col}`;
  } else {
    const col = startCol + (pinCount - pin);
    return `bb${board}:E:${col}`;
  }
}

/** Human-readable label for a node ID (used in tooltips). */
export function formatNodeLabel(rawNodeId: string): string {
  const nodeId = normalizeNodeId(rawNodeId);
  if (nodeId.startsWith('bb1:') || nodeId.startsWith('bb2:')) {
    const [prefix, row, col] = nodeId.split(':');
    const b = prefix === 'bb2' ? 'BB2' : 'BB1';
    if (row === 'top+') return `${b} Top +5V (#${col})`;
    if (row === 'top-') return `${b} Top GND (#${col})`;
    if (row === 'bot+') return `${b} Bot +5V (#${col})`;
    if (row === 'bot-') return `${b} Bot GND (#${col})`;
    return `${b} ${row}${col}`;
  }
  if (nodeId.startsWith('kit:vcc:')) return '+5V VCC';
  if (nodeId.startsWith('kit:gnd:')) return 'GND (0V)';
  if (nodeId.startsWith('kit:clk:')) return 'CLK OUT';
  if (nodeId.startsWith('kit:in:')) {
    const idx = Number(nodeId.split(':')[2]);
    return `IN S${idx}`;
  }
  if (nodeId.startsWith('kit:out:')) {
    const idx = Number(nodeId.split(':')[2]);
    return `OUT L${idx}`;
  }
  return nodeId;
}

class UnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    let curr = x;
    while (this.parent.has(curr) && this.parent.get(curr) !== curr) {
      curr = this.parent.get(curr)!;
    }
    // Path compression
    let p = x;
    while (p !== curr) {
      const next = this.parent.get(p)!;
      this.parent.set(p, curr);
      p = next;
    }
    if (!this.parent.has(curr)) {
      this.parent.set(curr, curr);
    }
    return curr;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      this.parent.set(rb, ra);
    }
  }
}

function resolveNetLevel(hasHigh: boolean, hasLow: boolean): SignalLevel {
  if (hasHigh && hasLow) return 'CONFLICT';
  if (hasHigh) return 'HIGH';
  if (hasLow) return 'LOW';
  return 'FLOAT';
}

export function runSimulation(params: {
  powerOn: boolean;
  inputSwitches: boolean[];
  clockHigh: boolean;
  placedIcs: PlacedIc[];
  wires: JumperWire[];
  prevInternalStates: Record<string, Record<string, number>>;
  allowSequentialEdge?: boolean;
}): SimulationResult {
  const {
    powerOn,
    inputSwitches,
    clockHigh,
    placedIcs,
    wires,
    prevInternalStates,
    allowSequentialEdge = true,
  } = params;

  if (!powerOn) {
    const icPowerStatus: SimulationResult['icPowerStatus'] = {};
    const icPinStates: SimulationResult['icPinStates'] = {};
    for (const ic of placedIcs) {
      icPowerStatus[ic.id] = { vccOk: false, gndOk: false, powered: false };
      icPinStates[ic.id] = {};
    }
    return {
      nodeStates: {},
      ledStates: Array(14).fill('FLOAT'),
      icPowerStatus,
      icPinStates,
      warnings: [],
      icInternalStates: {},
    };
  }

  const uf = new UnionFind();
  for (const wire of wires) {
    uf.union(getElectricalGroup(wire.from), getElectricalGroup(wire.to));
  }

  // Track fixed drivers per root net
  const fixedDrivers = new Map<string, { high: boolean; low: boolean }>();
  const addFixedDriver = (nodeId: string, val: 0 | 1) => {
    const root = uf.find(getElectricalGroup(nodeId));
    const entry = fixedDrivers.get(root) ?? { high: false, low: false };
    if (val === 1) entry.high = true;
    else entry.low = true;
    fixedDrivers.set(root, entry);
  };

  addFixedDriver('kit:vcc:0', 1);
  addFixedDriver('kit:vcc:1', 1);
  addFixedDriver('kit:gnd:0', 0);
  addFixedDriver('kit:gnd:1', 0);
  addFixedDriver('kit:clk:0', clockHigh ? 1 : 0);
  inputSwitches.forEach((on, idx) => {
    addFixedDriver(`kit:in:${idx}`, on ? 1 : 0);
  });

  // Dynamic drivers from IC outputs: icId -> Map<rootNet, { high, low }>
  let netLevels = new Map<string, SignalLevel>();
  const icPowerStatus: SimulationResult['icPowerStatus'] = {};
  const nextInternalStates: Record<string, Record<string, number>> = {};

  // Initialize netLevels with fixed drivers
  for (const [root, d] of fixedDrivers.entries()) {
    netLevels.set(root, resolveNetLevel(d.high, d.low));
  }

  const getNetLevel = (nodeId: string): SignalLevel => {
    const root = uf.find(getElectricalGroup(nodeId));
    return netLevels.get(root) ?? 'FLOAT';
  };

  const MAX_PASSES = 10;
  const settleCombinational = (
    statesMap: Record<string, Record<string, number>>
  ) => {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const passDrivers = new Map<string, { high: boolean; low: boolean }>();
      for (const [root, d] of fixedDrivers.entries()) {
        passDrivers.set(root, { ...d });
      }

      for (const placed of placedIcs) {
        const def = getIcDefinition(placed.icId);
        if (!def) continue;
        const board = placed.board ?? 1;

        const vccPins = def.pins.filter((p) => p.direction === 'VCC');
        const gndPins = def.pins.filter((p) => p.direction === 'GND');

        const vccOk =
          vccPins.length > 0 &&
          vccPins.every(
            (p) =>
              getNetLevel(
                getIcPinHoleId(p.pin, def.pinCount, placed.startCol, board)
              ) === 'HIGH'
          );
        const gndOk =
          gndPins.length > 0 &&
          gndPins.every(
            (p) =>
              getNetLevel(
                getIcPinHoleId(p.pin, def.pinCount, placed.startCol, board)
              ) === 'LOW'
          );

        const powered = vccOk && gndOk;
        icPowerStatus[placed.id] = { vccOk, gndOk, powered };

        if (!powered) continue;

        const evalResult = def.evaluate({
          readPin: (pin) =>
            getNetLevel(getIcPinHoleId(pin, def.pinCount, placed.startCol, board)),
          prevState: statesMap[placed.id] ?? {},
          allowEdge: false,
        });

        for (const [pinStr, val] of Object.entries(evalResult.outputs)) {
          if (val === null) continue;
          const pin = Number(pinStr);
          const holeId = getIcPinHoleId(pin, def.pinCount, placed.startCol, board);
          const root = uf.find(getElectricalGroup(holeId));
          const entry = passDrivers.get(root) ?? { high: false, low: false };
          if (val === 1) entry.high = true;
          else entry.low = true;
          passDrivers.set(root, entry);
        }
      }

      const nextNetLevels = new Map<string, SignalLevel>();
      for (const [root, d] of passDrivers.entries()) {
        nextNetLevels.set(root, resolveNetLevel(d.high, d.low));
      }

      let changed = nextNetLevels.size !== netLevels.size;
      if (!changed) {
        for (const [k, v] of nextNetLevels.entries()) {
          if (netLevels.get(k) !== v) {
            changed = true;
            break;
          }
        }
      }
      netLevels = nextNetLevels;
      if (!changed) break;
    }
  };

  // Phase 1: Settle combinational logic before clock edge
  settleCombinational(prevInternalStates);

  // Phase 2 & 3: Capture synchronous clock edges and propagate across ripple/cascaded stages
  if (allowSequentialEdge) {
    const workingStates: Record<string, Record<string, number>> = { ...prevInternalStates };
    const MAX_RIPPLE_PASSES = 6;
    for (let rPass = 0; rPass < MAX_RIPPLE_PASSES; rPass++) {
      let anyEdgeChanged = false;
      for (const placed of placedIcs) {
        const def = getIcDefinition(placed.icId);
        if (!def || !icPowerStatus[placed.id]?.powered) continue;
        const board = placed.board ?? 1;
        const prev = workingStates[placed.id] ?? {};
        const evalResult = def.evaluate({
          readPin: (pin) =>
            getNetLevel(getIcPinHoleId(pin, def.pinCount, placed.startCol, board)),
          prevState: prev,
          allowEdge: true,
        });
        if (evalResult.nextState) {
          const next = evalResult.nextState;
          const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
          let differs = false;
          for (const k of keys) {
            if (prev[k] !== next[k]) {
              differs = true;
              break;
            }
          }
          workingStates[placed.id] = next;
          nextInternalStates[placed.id] = next;
          if (differs) anyEdgeChanged = true;
        }
      }
      if (!anyEdgeChanged) break;
      settleCombinational(workingStates);
    }
  }

  // Collect warnings for conflicts
  const warnings: string[] = [];
  const vccRoot = uf.find(getElectricalGroup('kit:vcc:0'));
  const gndRoot = uf.find(getElectricalGroup('kit:gnd:0'));
  if (vccRoot === gndRoot) {
    warnings.push('Short circuit detected: +5V VCC is connected directly to GND!');
  } else {
    for (const level of netLevels.values()) {
      if (level === 'CONFLICT') {
        warnings.push(
          'Signal conflict detected: two outputs or supply rails are driving opposite logic levels on the same node.'
        );
        break;
      }
    }
  }

  // Populate nodeStates for all relevant nodes (rails, strips with non-float, kit sockets, wire endpoints)
  const nodeStates: Record<string, SignalLevel> = {};
  const recordNode = (nodeId: string) => {
    const level = getNetLevel(nodeId);
    if (level !== 'FLOAT') {
      nodeStates[nodeId] = level;
    }
  };

  for (const b of [1, 2] as const) {
    for (const rail of ['top+', 'top-', 'bot+', 'bot-']) {
      const level = netLevels.get(uf.find(`rail${b}:${rail}`)) ?? 'FLOAT';
      if (level !== 'FLOAT') {
        nodeStates[`rail${b}:${rail}`] = level;
      }
    }
    for (let c = 1; c <= BREADBOARD_COLS; c++) {
      const topLevel = netLevels.get(uf.find(`strip${b}:top:${c}`)) ?? 'FLOAT';
      if (topLevel !== 'FLOAT') nodeStates[`strip${b}:top:${c}`] = topLevel;
      const botLevel = netLevels.get(uf.find(`strip${b}:bot:${c}`)) ?? 'FLOAT';
      if (botLevel !== 'FLOAT') nodeStates[`strip${b}:bot:${c}`] = botLevel;
    }
  }
  for (const id of ['kit:vcc:0', 'kit:vcc:1', 'kit:gnd:0', 'kit:gnd:1', 'kit:clk:0']) {
    recordNode(id);
  }
  for (let i = 0; i < 14; i++) {
    recordNode(`kit:in:${i}`);
    recordNode(`kit:out:${i}`);
  }

  const ledStates: SignalLevel[] = Array.from({ length: 14 }, (_, i) =>
    getNetLevel(`kit:out:${i}`)
  );

  const icPinStates: SimulationResult['icPinStates'] = {};
  for (const placed of placedIcs) {
    const def = getIcDefinition(placed.icId);
    if (!def) continue;
    const board = placed.board ?? 1;
    icPinStates[placed.id] = {};
    for (const p of def.pins) {
      icPinStates[placed.id][p.pin] = getNetLevel(
        getIcPinHoleId(p.pin, def.pinCount, placed.startCol, board)
      );
    }
  }

  return {
    nodeStates,
    ledStates,
    icPowerStatus,
    icPinStates,
    warnings,
    icInternalStates: nextInternalStates,
  };
}
