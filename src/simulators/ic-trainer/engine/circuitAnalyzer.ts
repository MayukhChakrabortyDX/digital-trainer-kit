import { getIcDefinition } from '../data/ics';
import type {
  IcDefinition,
  JumperWire,
  PlacedIc,
  SignalLevel,
} from '../types/trainer';
import {
  detectCircuitPorts,
  getRegisteredCustomBlueprint,
  loadCustomIcBlueprints,
} from './customIc';
import type { CustomIcBlueprint } from '../types/trainer';
import {
  getElectricalGroup,
  getIcPinHoleId,
  normalizeNodeId,
  runSimulation,
} from './simulator';

export type GateSymbolKind =
  | 'AND'
  | 'NAND'
  | 'OR'
  | 'NOR'
  | 'XOR'
  | 'NOT'
  | 'BLOCK';

export interface AnalyzedGateNode {
  id: string;
  kind: GateSymbolKind;
  icInstanceId: string;
  icName: string;
  subLabel: string;
  inputPins: { pin: number; name: string; netRoot: string; label: string }[];
  outputPins: { pin: number; name: string; netRoot: string; label: string }[];
  layer: number;
}

export interface AnalyzedPort {
  nodeId: string;
  label: string;
  netRoot: string;
}

export interface AnalyzedIcRequirement {
  icId: string;
  ic: IcDefinition;
  quantity: number;
  gatesUsed: number;
  purpose: string;
}

export interface SopLiteral {
  label: string;
  negated: boolean;
}

export interface BooleanExpressionResult {
  outputLabel: string;
  nodeId: string;
  symbolicExpr: string;
  simplifiedSop: string;
  sopTerms: SopLiteral[][];
  constantValue: '0' | '1' | null;
}

export interface SubTruthTable {
  title: string;
  inputLabels: string[];
  outputLabels: string[];
  rows: { inputs: (0 | 1 | 'X')[]; outputs: (0 | 1 | 'X')[] }[];
  rawRowCount: number;
}

export interface TruthTableData {
  inputLabels: string[];
  inputGroups: string[][];
  outputLabels: string[];
  rows: { inputs: (0 | 1 | 'X')[]; outputs: (0 | 1 | 'X')[] }[];
  subTables?: SubTruthTable[];
  rawRowCount: number;
  truncatedInputs: boolean;
  hasSequential: boolean;
}

export interface CircuitAnalysisReport {
  generatedAt: string;
  inputs: AnalyzedPort[];
  outputs: AnalyzedPort[];
  gates: AnalyzedGateNode[];
  edges: {
    fromId: string;
    fromPinIndex: number;
    toId: string;
    toPinIndex: number;
    netRoot: string;
    label: string;
  }[];
  requiredIcs: AnalyzedIcRequirement[];
  expressions: BooleanExpressionResult[];
  truthTable: TruthTableData;
}

class LocalUnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    let curr = x;
    while (this.parent.has(curr) && this.parent.get(curr) !== curr) {
      curr = this.parent.get(curr)!;
    }
    let p = x;
    while (p !== curr) {
      const next = this.parent.get(p)!;
      this.parent.set(p, curr);
      p = next;
    }
    if (!this.parent.has(curr)) this.parent.set(curr, curr);
    return curr;
  }

  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

interface SubUnitSpec {
  kind: GateSymbolKind;
  subLabel: string;
  inPins: number[];
  outPins: number[];
}

function getIcSubUnits(ic: IcDefinition): SubUnitSpec[] {
  switch (ic.id) {
    case '7400':
      return [
        { kind: 'NAND', subLabel: 'G1', inPins: [1, 2], outPins: [3] },
        { kind: 'NAND', subLabel: 'G2', inPins: [4, 5], outPins: [6] },
        { kind: 'NAND', subLabel: 'G3', inPins: [9, 10], outPins: [8] },
        { kind: 'NAND', subLabel: 'G4', inPins: [12, 13], outPins: [11] },
      ];
    case '7408':
      return [
        { kind: 'AND', subLabel: 'G1', inPins: [1, 2], outPins: [3] },
        { kind: 'AND', subLabel: 'G2', inPins: [4, 5], outPins: [6] },
        { kind: 'AND', subLabel: 'G3', inPins: [9, 10], outPins: [8] },
        { kind: 'AND', subLabel: 'G4', inPins: [12, 13], outPins: [11] },
      ];
    case '7432':
      return [
        { kind: 'OR', subLabel: 'G1', inPins: [1, 2], outPins: [3] },
        { kind: 'OR', subLabel: 'G2', inPins: [4, 5], outPins: [6] },
        { kind: 'OR', subLabel: 'G3', inPins: [9, 10], outPins: [8] },
        { kind: 'OR', subLabel: 'G4', inPins: [12, 13], outPins: [11] },
      ];
    case '7486':
      return [
        { kind: 'XOR', subLabel: 'G1', inPins: [1, 2], outPins: [3] },
        { kind: 'XOR', subLabel: 'G2', inPins: [4, 5], outPins: [6] },
        { kind: 'XOR', subLabel: 'G3', inPins: [9, 10], outPins: [8] },
        { kind: 'XOR', subLabel: 'G4', inPins: [12, 13], outPins: [11] },
      ];
    case '7402':
      return [
        { kind: 'NOR', subLabel: 'G1', inPins: [2, 3], outPins: [1] },
        { kind: 'NOR', subLabel: 'G2', inPins: [5, 6], outPins: [4] },
        { kind: 'NOR', subLabel: 'G3', inPins: [8, 9], outPins: [10] },
        { kind: 'NOR', subLabel: 'G4', inPins: [11, 12], outPins: [13] },
      ];
    case '7404':
      return [
        { kind: 'NOT', subLabel: 'U1', inPins: [1], outPins: [2] },
        { kind: 'NOT', subLabel: 'U2', inPins: [3], outPins: [4] },
        { kind: 'NOT', subLabel: 'U3', inPins: [5], outPins: [6] },
        { kind: 'NOT', subLabel: 'U4', inPins: [9], outPins: [8] },
        { kind: 'NOT', subLabel: 'U5', inPins: [11], outPins: [10] },
        { kind: 'NOT', subLabel: 'U6', inPins: [13], outPins: [12] },
      ];
    case '7410':
      return [
        { kind: 'NAND', subLabel: 'G1', inPins: [1, 2, 13], outPins: [12] },
        { kind: 'NAND', subLabel: 'G2', inPins: [3, 4, 5], outPins: [6] },
        { kind: 'NAND', subLabel: 'G3', inPins: [9, 10, 11], outPins: [8] },
      ];
    case '7411':
      return [
        { kind: 'AND', subLabel: 'G1', inPins: [1, 2, 13], outPins: [12] },
        { kind: 'AND', subLabel: 'G2', inPins: [3, 4, 5], outPins: [6] },
        { kind: 'AND', subLabel: 'G3', inPins: [9, 10, 11], outPins: [8] },
      ];
    case '7427':
      return [
        { kind: 'NOR', subLabel: 'G1', inPins: [1, 2, 13], outPins: [12] },
        { kind: 'NOR', subLabel: 'G2', inPins: [3, 4, 5], outPins: [6] },
        { kind: 'NOR', subLabel: 'G3', inPins: [9, 10, 11], outPins: [8] },
      ];
    case '7420':
      return [
        { kind: 'NAND', subLabel: 'G1', inPins: [1, 2, 4, 5], outPins: [6] },
        { kind: 'NAND', subLabel: 'G2', inPins: [9, 10, 12, 13], outPins: [8] },
      ];
    case '7421':
      return [
        { kind: 'AND', subLabel: 'G1', inPins: [1, 2, 4, 5], outPins: [6] },
        { kind: 'AND', subLabel: 'G2', inPins: [9, 10, 12, 13], outPins: [8] },
      ];
    case '7474':
      return [
        { kind: 'BLOCK', subLabel: 'D-FF 1', inPins: [2, 3, 1, 4], outPins: [5, 6] },
        { kind: 'BLOCK', subLabel: 'D-FF 2', inPins: [12, 11, 13, 10], outPins: [9, 8] },
      ];
    case '7476':
      return [
        { kind: 'BLOCK', subLabel: 'JK-FF 1', inPins: [4, 16, 1, 2, 3], outPins: [15, 14] },
        { kind: 'BLOCK', subLabel: 'JK-FF 2', inPins: [9, 12, 6, 7, 8], outPins: [11, 10] },
      ];
    default: {
      const inPins = ic.pins.filter((p) => p.direction === 'INPUT').map((p) => p.pin);
      const outPins = ic.pins.filter((p) => p.direction === 'OUTPUT').map((p) => p.pin);
      return [{ kind: 'BLOCK', subLabel: ic.name, inPins, outPins }];
    }
  }
}

interface MinimizedSopResult {
  simplifiedSop: string;
  sopTerms: SopLiteral[][];
  constantValue: '0' | '1' | null;
}

/**
 * Simple Quine-McCluskey / Prime Implicant SOP minimizer for up to 6 variables.
 */
function minimizeSop(
  inputLabels: string[],
  rows: { inputs: (0 | 1)[]; outputs: (0 | 1 | 'X')[] }[],
  outIdx: number
): MinimizedSopResult {
  const nVars = inputLabels.length;
  if (nVars === 0 || rows.length === 0) {
    const val = rows[0]?.outputs[outIdx];
    const c = val === 1 ? '1' : '0';
    return { simplifiedSop: c, sopTerms: [], constantValue: c };
  }

  const minterms: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].outputs[outIdx] === 1) {
      let code = 0;
      for (let b = 0; b < nVars; b++) {
        code = (code << 1) | rows[i].inputs[b];
      }
      minterms.push(code);
    }
  }

  if (minterms.length === 0) {
    return { simplifiedSop: '0', sopTerms: [], constantValue: '0' };
  }
  if (minterms.length === 1 << nVars) {
    return { simplifiedSop: '1', sopTerms: [], constantValue: '1' };
  }

  // Implicant representation: { val, mask } where bit=1 in mask means don't-care ('-')
  interface Implicant {
    val: number;
    mask: number;
    used: boolean;
  }

  let current: Implicant[] = minterms.map((m) => ({ val: m, mask: 0, used: false }));
  const primes: Implicant[] = [];

  while (current.length > 0) {
    const nextMap = new Map<string, Implicant>();
    for (let i = 0; i < current.length; i++) {
      for (let j = i + 1; j < current.length; j++) {
        const a = current[i];
        const b = current[j];
        if (a.mask !== b.mask) continue;
        const diff = (a.val ^ b.val) & ~a.mask;
        if (diff !== 0 && (diff & (diff - 1)) === 0) {
          a.used = true;
          b.used = true;
          const nextMask = a.mask | diff;
          const nextVal = a.val & ~nextMask;
          const key = `${nextVal}:${nextMask}`;
          if (!nextMap.has(key)) {
            nextMap.set(key, { val: nextVal, mask: nextMask, used: false });
          }
        }
      }
    }
    for (const imp of current) {
      if (!imp.used) primes.push(imp);
    }
    current = Array.from(nextMap.values());
  }

  // Greedy essential cover over minterms
  const uncovered = new Set(minterms);
  const chosen: Implicant[] = [];
  while (uncovered.size > 0 && primes.length > 0) {
    let bestImp: Implicant | null = null;
    let bestCount = -1;
    for (const imp of primes) {
      let count = 0;
      for (const m of uncovered) {
        if ((m & ~imp.mask) === imp.val) count++;
      }
      if (count > bestCount) {
        bestCount = count;
        bestImp = imp;
      }
    }
    if (!bestImp || bestCount <= 0) break;
    chosen.push(bestImp);
    for (const m of Array.from(uncovered)) {
      if ((m & ~bestImp.mask) === bestImp.val) uncovered.delete(m);
    }
  }

  const sopTerms: SopLiteral[][] = [];
  const termStrings = chosen.map((imp) => {
    const parts: string[] = [];
    const literals: SopLiteral[] = [];
    for (let b = 0; b < nVars; b++) {
      const bitPos = nVars - 1 - b;
      if ((imp.mask >> bitPos) & 1) continue;
      const isOne = ((imp.val >> bitPos) & 1) === 1;
      parts.push(isOne ? inputLabels[b] : `${inputLabels[b]}'`);
      literals.push({ label: inputLabels[b], negated: !isOne });
    }
    if (literals.length > 0) sopTerms.push(literals);
    return parts.length > 0 ? parts.join('·') : '1';
  });

  return {
    simplifiedSop: termStrings.join(' + '),
    sopTerms,
    constantValue: null,
  };
}

function deduplicateOverlappingIcs(placedIcs: PlacedIc[]): PlacedIc[] {
  // If two placed ICs occupy the exact same/overlapping columns on the same board,
  // keep the later (topmost) IC so a hidden IC underneath cannot corrupt analysis.
  const kept: PlacedIc[] = [];
  for (let i = placedIcs.length - 1; i >= 0; i--) {
    const cur = placedIcs[i];
    const curDef = getIcDefinition(cur.icId);
    const curSpan = curDef ? curDef.pinCount / 2 : 7;
    const curBoard = cur.board ?? 1;
    const curStart = cur.startCol;
    const curEnd = curStart + curSpan - 1;

    const overlapsKept = kept.some((k) => {
      if ((k.board ?? 1) !== curBoard) return false;
      const kDef = getIcDefinition(k.icId);
      const kSpan = kDef ? kDef.pinCount / 2 : 7;
      const kStart = k.startCol;
      const kEnd = kStart + kSpan - 1;
      return curStart <= kEnd && kStart <= curEnd;
    });

    if (!overlapsKept) kept.push(cur);
  }
  return kept.reverse();
}

export function analyzeDigitalCircuit(
  placedIcs: PlacedIc[],
  wires: JumperWire[]
): CircuitAnalysisReport {
  const effectivePlacedIcs = deduplicateOverlappingIcs(placedIcs);
  const uf = new LocalUnionFind();
  for (const w of wires) {
    uf.union(getElectricalGroup(w.from), getElectricalGroup(w.to));
  }

  // Load saved custom IC blueprints so placed custom ICs expand to their real internal gates
  const customBlueprints = new Map<string, CustomIcBlueprint>();
  for (const bp of loadCustomIcBlueprints()) {
    customBlueprints.set(bp.id, bp);
  }

  // Collect all placed ICs + wires (recursively expanding any custom IC blueprints into the same netlist!)
  const expandedIcs: { placed: PlacedIc; prefix: string }[] = [];
  const wireRoots = new Set<string>();
  for (const w of wires) {
    wireRoots.add(uf.find(getElectricalGroup(w.from)));
    wireRoots.add(uf.find(getElectricalGroup(w.to)));
  }

  const expandPlacedIc = (
    placed: PlacedIc,
    prefix: string,
    parentUf: LocalUnionFind,
    depth: number
  ) => {
    const def = getIcDefinition(placed.icId);
    if (!def) return;
    const bp = customBlueprints.get(def.id) ?? getRegisteredCustomBlueprint(def.id);
    if (!bp || depth > 4) {
      expandedIcs.push({ placed, prefix });
      return;
    }

    const board = placed.board ?? 1;
    const subPrefix = `${prefix}${placed.id}:`;
    // Map each internal blueprint kit:in:X / kit:out:Y / kit:clk:0 to the external pin's electrical group
    for (const w of bp.wires) {
      const a = `${subPrefix}${getElectricalGroup(w.from)}`;
      const b = `${subPrefix}${getElectricalGroup(w.to)}`;
      parentUf.union(a, b);
      wireRoots.add(parentUf.find(a));
      wireRoots.add(parentUf.find(b));
    }

    for (const [pinStr, binding] of Object.entries(bp.pinBindings)) {
      const pinNum = Number(pinStr);
      const extHole = getIcPinHoleId(pinNum, def.pinCount, placed.startCol, board);
      const extGroup = `${prefix}${getElectricalGroup(extHole)}`;
      const intGroup = `${subPrefix}${getElectricalGroup(binding.sourceNodeId)}`;
      parentUf.union(extGroup, intGroup);
      wireRoots.add(parentUf.find(extGroup));
    }

    for (const innerIc of bp.ics) {
      expandPlacedIc(innerIc, subPrefix, parentUf, depth + 1);
    }
  };

  for (const placed of effectivePlacedIcs) {
    expandPlacedIc(placed, '', uf, 0);
  }

  // Map every wired hole / socket netRoot -> human label
  const netLabels = new Map<string, string>();
  for (const w of wires) {
    wireRoots.add(uf.find(getElectricalGroup(w.from)));
    wireRoots.add(uf.find(getElectricalGroup(w.to)));
  }

  for (const i of [0, 1]) {
    netLabels.set(uf.find(getElectricalGroup(`kit:vcc:${i}`)), '+5V');
    netLabels.set(uf.find(getElectricalGroup(`kit:gnd:${i}`)), 'GND');
  }
  netLabels.set(uf.find(getElectricalGroup('kit:clk:0')), 'CLK');
  for (let i = 0; i < 14; i++) {
    const inRoot = uf.find(getElectricalGroup(`kit:in:${i}`));
    if (!netLabels.has(inRoot)) netLabels.set(inRoot, `S${i}`);
    const outRoot = uf.find(getElectricalGroup(`kit:out:${i}`));
    if (!netLabels.has(outRoot)) netLabels.set(outRoot, `L${i}`);
  }

  const detected = detectCircuitPorts(wires);
  const inputs: AnalyzedPort[] = detected.inputs.map((inp) => ({
    nodeId: inp.nodeId,
    label: inp.nodeId === 'kit:clk:0' ? 'CLK' : `S${inp.nodeId.split(':')[2]}`,
    netRoot: uf.find(getElectricalGroup(inp.nodeId)),
  }));

  // When wired switches are separated into 2+ groups by skipped switches,
  // rename each group with distinct letters (A0, A1 / B0, B1, B2, ... / C0, ...).
  const switchInputs = inputs
    .filter((i) => i.nodeId.startsWith('kit:in:'))
    .sort((a, b) => Number(a.nodeId.split(':')[2]) - Number(b.nodeId.split(':')[2]));
  const rawSwitchGroups: AnalyzedPort[][] = [];
  let prevIdx = -1;
  for (const inp of switchInputs) {
    const swIdx = Number(inp.nodeId.split(':')[2]);
    if (rawSwitchGroups.length === 0 || swIdx - prevIdx > 1) {
      rawSwitchGroups.push([inp]);
    } else {
      rawSwitchGroups[rawSwitchGroups.length - 1].push(inp);
    }
    prevIdx = swIdx;
  }
  if (rawSwitchGroups.length >= 2) {
    rawSwitchGroups.forEach((grp, gIdx) => {
      const prefix = String.fromCharCode(65 + (gIdx % 26));
      grp.forEach((inp, localIdx) => {
        inp.label = `${prefix}${localIdx}`;
        netLabels.set(inp.netRoot, inp.label);
      });
    });
  }

  const outputs: AnalyzedPort[] = detected.outputs.map((out) => ({
    nodeId: out.nodeId,
    label: `L${out.nodeId.split(':')[2]}`,
    netRoot: uf.find(getElectricalGroup(out.nodeId)),
  }));

  // Build Active Sub-Gates
  const gates: AnalyzedGateNode[] = [];
  const sequentialIcIds: string[] = [];
  let hasSequential = false;

  for (const { placed, prefix } of expandedIcs) {
    const def = getIcDefinition(placed.icId);
    if (!def) continue;
    if (
      def.category === 'Flip-Flops' ||
      ['7490', '7493', '74164'].includes(def.id)
    ) {
      hasSequential = true;
      sequentialIcIds.push(def.id);
    }

    const board = placed.board ?? 1;

    // Determine active sub-units (any sub-unit with at least one wired output or wired input)
    const subUnits = getIcSubUnits(def);
    for (const unit of subUnits) {
      const mappedIns = unit.inPins.map((pinNum) => {
        const pinDef = def.pins.find((p) => p.pin === pinNum);
        const holeId = getIcPinHoleId(pinNum, def.pinCount, placed.startCol, board);
        const root = uf.find(`${prefix}${getElectricalGroup(holeId)}`);
        return {
          pin: pinNum,
          name: pinDef?.name ?? `P${pinNum}`,
          netRoot: root,
          label: netLabels.get(root) ?? (wireRoots.has(root) ? `N_${pinNum}` : '1 (Float)'),
        };
      });
      const mappedOuts = unit.outPins.map((pinNum) => {
        const pinDef = def.pins.find((p) => p.pin === pinNum);
        const holeId = getIcPinHoleId(pinNum, def.pinCount, placed.startCol, board);
        const root = uf.find(`${prefix}${getElectricalGroup(holeId)}`);
        return {
          pin: pinNum,
          name: pinDef?.name ?? `P${pinNum}`,
          netRoot: root,
          label: netLabels.get(root) ?? `N_${placed.startCol}_${pinNum}`,
        };
      });

      const hasWiredOutput = mappedOuts.some((o) => wireRoots.has(o.netRoot));
      const hasWiredInput = mappedIns.some((i) => wireRoots.has(i.netRoot));
      if (!hasWiredOutput && !hasWiredInput) continue;

      gates.push({
        id: `${prefix}${placed.id}:${unit.subLabel}`,
        kind: unit.kind,
        icInstanceId: placed.id,
        icName: def.name,
        subLabel: unit.subLabel,
        inputPins: mappedIns,
        outputPins: mappedOuts,
        layer: 0,
      });
    }
  }

  // Prune dead gates whose outputs never reach any connected output LED (when outputs exist)
  let activeGates = gates;
  if (outputs.length > 0 && gates.length > 0) {
    const prodMap = new Map<string, AnalyzedGateNode>();
    for (const g of gates) {
      for (const o of g.outputPins) {
        if (!prodMap.has(o.netRoot)) prodMap.set(o.netRoot, g);
      }
    }
    const liveGateIds = new Set<string>();
    const queue: AnalyzedGateNode[] = [];
    for (const outPort of outputs) {
      const g = prodMap.get(outPort.netRoot);
      if (g && !liveGateIds.has(g.id)) {
        liveGateIds.add(g.id);
        queue.push(g);
      }
    }
    while (queue.length > 0) {
      const cur = queue.pop()!;
      for (const inp of cur.inputPins) {
        const g = prodMap.get(inp.netRoot);
        if (g && !liveGateIds.has(g.id)) {
          liveGateIds.add(g.id);
          queue.push(g);
        }
      }
    }
    if (liveGateIds.size > 0) {
      activeGates = gates.filter((g) => liveGateIds.has(g.id));
    }
  }
  gates.length = 0;
  gates.push(...activeGates);

  // Assign topological layers to gates for clean left-to-right schematic layout
  const producerByNet = new Map<string, { gateId: string; outIdx: number }>();
  for (const g of gates) {
    g.outputPins.forEach((o, idx) => {
      if (!producerByNet.has(o.netRoot)) {
        producerByNet.set(o.netRoot, { gateId: g.id, outIdx: idx });
      }
    });
  }

  const edges: CircuitAnalysisReport['edges'] = [];
  for (const g of gates) {
    g.inputPins.forEach((inp, inIdx) => {
      const prod = producerByNet.get(inp.netRoot);
      if (prod && prod.gateId !== g.id) {
        edges.push({
          fromId: prod.gateId,
          fromPinIndex: prod.outIdx,
          toId: g.id,
          toPinIndex: inIdx,
          netRoot: inp.netRoot,
          label: inp.label,
        });
      } else {
        const srcPort = inputs.find((p) => p.netRoot === inp.netRoot);
        if (srcPort) {
          edges.push({
            fromId: `IN:${srcPort.nodeId}`,
            fromPinIndex: 0,
            toId: g.id,
            toPinIndex: inIdx,
            netRoot: inp.netRoot,
            label: srcPort.label,
          });
        }
      }
    });
  }

  for (const outPort of outputs) {
    const prod = producerByNet.get(outPort.netRoot);
    if (prod) {
      edges.push({
        fromId: prod.gateId,
        fromPinIndex: prod.outIdx,
        toId: `OUT:${outPort.nodeId}`,
        toPinIndex: 0,
        netRoot: outPort.netRoot,
        label: outPort.label,
      });
    } else {
      const srcPort = inputs.find((p) => p.netRoot === outPort.netRoot);
      if (srcPort) {
        edges.push({
          fromId: `IN:${srcPort.nodeId}`,
          fromPinIndex: 0,
          toId: `OUT:${outPort.nodeId}`,
          toPinIndex: 0,
          netRoot: outPort.netRoot,
          label: outPort.label,
        });
      }
    }
  }

  // Relax topological layers
  for (let iter = 0; iter < gates.length + 1; iter++) {
    for (const g of gates) {
      let maxInLayer = -1;
      for (const inp of g.inputPins) {
        const prod = producerByNet.get(inp.netRoot);
        if (prod && prod.gateId !== g.id) {
          const prodGate = gates.find((x) => x.id === prod.gateId);
          if (prodGate && prodGate.layer > maxInLayer) {
            maxInLayer = prodGate.layer;
          }
        }
      }
      g.layer = maxInLayer + 1;
    }
  }

  // Symbolic Boolean Expression builder
  const buildSymbolicExpr = (
    netRoot: string,
    visited: Set<string>
  ): string => {
    const inPort = inputs.find((p) => p.netRoot === netRoot);
    if (inPort) return inPort.label;
    const lbl = netLabels.get(netRoot);
    if (lbl === '+5V') return '1';
    if (lbl === 'GND') return '0';

    const prod = producerByNet.get(netRoot);
    if (!prod || visited.has(prod.gateId)) {
      return lbl ?? 'X';
    }
    const g = gates.find((x) => x.id === prod.gateId);
    if (!g) return lbl ?? 'X';

    const nextVisited = new Set(visited);
    nextVisited.add(g.id);
    const args = g.inputPins.map((p) => buildSymbolicExpr(p.netRoot, nextVisited));

    if (g.kind === 'NOT') return `${args[0]}'`;
    if (g.kind === 'AND') return `(${args.join(' · ')})`;
    if (g.kind === 'NAND') return `(${args.join(' · ')})'`;
    if (g.kind === 'OR') return `(${args.join(' + ')})`;
    if (g.kind === 'NOR') return `(${args.join(' + ')})'`;
    if (g.kind === 'XOR') return `(${args.join(' ⊕ ')})`;
    return `${g.icName}.${g.outputPins[prod.outIdx]?.name ?? 'Y'}(${args.join(', ')})`;
  };

  // Evaluate Truth Table via runSimulation (up to 6 combinational inputs)
  const combInputs = inputs
    .filter((i) => i.nodeId.startsWith('kit:in:'))
    .sort((a, b) => Number(a.nodeId.split(':')[2]) - Number(b.nodeId.split(':')[2]));
  const truncatedInputs = combInputs.length > 6;
  const activeInputs = combInputs.slice(0, 6);
  const inputLabels = activeInputs.map((i) => i.label);
  const outputLabels = outputs.map((o) => o.label);

  // Isolate contiguous groups of wired switches separated by skipped/unconnected switches
  const inputGroups: string[][] = [];
  let prevSwIdx = -1;
  for (const inp of activeInputs) {
    const swIdx = Number(inp.nodeId.split(':')[2]);
    if (inputGroups.length === 0 || swIdx - prevSwIdx > 1) {
      inputGroups.push([inp.label]);
    } else {
      inputGroups[inputGroups.length - 1].push(inp.label);
    }
    prevSwIdx = swIdx;
  }

  const levelToBit = (lvl: SignalLevel | undefined): 0 | 1 | 'X' => {
    if (lvl === 'HIGH') return 1;
    if (lvl === 'LOW') return 0;
    return 'X';
  };

  const totalRows = 1 << activeInputs.length;
  const rawRows: { inputs: (0 | 1)[]; outputs: (0 | 1 | 'X')[] }[] = [];
  for (let mask = 0; mask < totalRows; mask++) {
    const switches = Array(14).fill(false);
    const rowInputs: (0 | 1)[] = [];
    for (let b = 0; b < activeInputs.length; b++) {
      const bit = ((mask >> (activeInputs.length - 1 - b)) & 1) as 0 | 1;
      rowInputs.push(bit);
      const swIdx = Number(activeInputs[b].nodeId.split(':')[2]);
      switches[swIdx] = bit === 1;
    }

    const sim = runSimulation({
      powerOn: true,
      inputSwitches: switches,
      clockHigh: false,
      placedIcs: effectivePlacedIcs,
      wires: wires.map((w) => ({ ...w, from: normalizeNodeId(w.from), to: normalizeNodeId(w.to) })),
      prevInternalStates: {},
    });

    const rowOutputs = outputs.map((o) => {
      const idx = Number(o.nodeId.split(':')[2]);
      return levelToBit(sim.ledStates[idx]);
    });
    rawRows.push({ inputs: rowInputs, outputs: rowOutputs });
  }

  const stripOuterParens = (expr: string): string => {
    let s = expr;
    while (s.startsWith('(') && s.endsWith(')')) {
      let depth = 0;
      let matchesEnd = true;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '(') depth++;
        else if (s[i] === ')') depth--;
        if (depth === 0 && i < s.length - 1) {
          matchesEnd = false;
          break;
        }
      }
      if (!matchesEnd) break;
      s = s.slice(1, -1);
    }
    return s;
  };

  const getOutputDriverInputs = (outNetRoot: string): AnalyzedPort[] => {
    const visited = new Set<string>();
    const found = new Set<string>();
    const stack = [outNetRoot];
    while (stack.length > 0) {
      const root = stack.pop()!;
      if (visited.has(root)) continue;
      visited.add(root);
      const inPort = combInputs.find((p) => p.netRoot === root);
      if (inPort) {
        found.add(inPort.nodeId);
        continue;
      }
      const prod = producerByNet.get(root);
      if (prod) {
        const g = gates.find((x) => x.id === prod.gateId);
        if (g) {
          for (const inp of g.inputPins) {
            stack.push(inp.netRoot);
          }
        }
      }
    }
    return combInputs.filter((p) => found.has(p.nodeId));
  };

  const expressions: BooleanExpressionResult[] = outputs.map((o, idx) => {
    let sop: MinimizedSopResult;
    if (truncatedInputs) {
      const driverInputs = getOutputDriverInputs(o.netRoot);
      if (driverInputs.length > 0 && driverInputs.length <= 6) {
        const localRows: { inputs: (0 | 1)[]; outputs: (0 | 1 | 'X')[] }[] = [];
        const localTotal = 1 << driverInputs.length;
        for (let mask = 0; mask < localTotal; mask++) {
          const switches = Array(14).fill(false);
          const rowInputs: (0 | 1)[] = [];
          for (let b = 0; b < driverInputs.length; b++) {
            const bit = ((mask >> (driverInputs.length - 1 - b)) & 1) as 0 | 1;
            rowInputs.push(bit);
            switches[Number(driverInputs[b].nodeId.split(':')[2])] = bit === 1;
          }
          const sim = runSimulation({
            powerOn: true,
            inputSwitches: switches,
            clockHigh: false,
            placedIcs: effectivePlacedIcs,
            wires: wires.map((w) => ({
              ...w,
              from: normalizeNodeId(w.from),
              to: normalizeNodeId(w.to),
            })),
            prevInternalStates: {},
          });
          const outIdx = Number(o.nodeId.split(':')[2]);
          localRows.push({
            inputs: rowInputs,
            outputs: [levelToBit(sim.ledStates[outIdx])],
          });
        }
        sop = minimizeSop(
          driverInputs.map((d) => d.label),
          localRows,
          0
        );
      } else {
        sop = minimizeSop(inputLabels, rawRows, idx);
      }
    } else {
      sop = minimizeSop(inputLabels, rawRows, idx);
    }

    return {
      outputLabel: o.label,
      nodeId: o.nodeId,
      symbolicExpr: stripOuterParens(buildSymbolicExpr(o.netRoot, new Set())),
      simplifiedSop: sop.simplifiedSop,
      sopTerms: sop.sopTerms,
      constantValue: sop.constantValue,
    };
  });

  const displayRows: TruthTableData['rows'] =
    activeInputs.length >= 3 && outputs.length > 0
      ? inputGroups.length >= 2
        ? compressTruthTableByGroups(rawRows, inputGroups)
        : compressTruthTable(rawRows)
      : rawRows;

  // Keep the diagram matched to the actual ICs, active gates, and wiring traced from the breadboard
  // (including recursively expanded custom ICs). Only fall back to SOP gate synthesis when the circuit
  // contains an unexpanded combinational MSI BLOCK IC (e.g. 74LS153 MUX, 74LS138 decoder).
  let finalGates = gates;
  let finalEdges = edges;

  const hasBlockGates = gates.some((g) => g.kind === 'BLOCK');
  if (!hasSequential && hasBlockGates && expressions.length > 0) {
    const syn = synthesizeSopGateDiagram(inputs, outputs, expressions);
    if (syn.gates.length > 0) {
      finalGates = syn.gates;
      finalEdges = syn.edges;
    }
  }

  const requiredIcs = computeRequiredIcs(finalGates, sequentialIcIds);

  // Detect independent sub-circuits (disjoint input/output connected components)
  // so multi-module boards (e.g. two 4-bit converters) render clean separate truth tables!
  const subTables: SubTruthTable[] = [];
  if (outputs.length >= 2 && combInputs.length >= 2) {
    const compUf = new LocalUnionFind();
    for (const o of outputs) {
      const drivers = getOutputDriverInputs(o.netRoot);
      for (const d of drivers) {
        compUf.union(`OUT:${o.nodeId}`, `IN:${d.nodeId}`);
      }
    }
    const compMap = new Map<string, { ins: AnalyzedPort[]; outs: AnalyzedPort[] }>();
    for (const o of outputs) {
      const root = compUf.find(`OUT:${o.nodeId}`);
      const c = compMap.get(root) ?? { ins: [], outs: [] };
      c.outs.push(o);
      compMap.set(root, c);
    }
    for (const inp of combInputs) {
      const root = compUf.find(`IN:${inp.nodeId}`);
      const c = compMap.get(root);
      if (c) c.ins.push(inp);
    }
    const validComps = Array.from(compMap.values()).filter(
      (c) => c.ins.length > 0 && c.outs.length > 0
    );
    if (validComps.length >= 2) {
      validComps.forEach((c, cIdx) => {
        const subIns = c.ins.slice(0, 6);
        const subRaw: { inputs: (0 | 1)[]; outputs: (0 | 1 | 'X')[] }[] = [];
        const subTotal = 1 << subIns.length;
        for (let mask = 0; mask < subTotal; mask++) {
          const switches = Array(14).fill(false);
          const rowInputs: (0 | 1)[] = [];
          for (let b = 0; b < subIns.length; b++) {
            const bit = ((mask >> (subIns.length - 1 - b)) & 1) as 0 | 1;
            rowInputs.push(bit);
            switches[Number(subIns[b].nodeId.split(':')[2])] = bit === 1;
          }
          const sim = runSimulation({
            powerOn: true,
            inputSwitches: switches,
            clockHigh: false,
            placedIcs: effectivePlacedIcs,
            wires: wires.map((w) => ({
              ...w,
              from: normalizeNodeId(w.from),
              to: normalizeNodeId(w.to),
            })),
            prevInternalStates: {},
          });
          subRaw.push({
            inputs: rowInputs,
            outputs: c.outs.map((o) =>
              levelToBit(sim.ledStates[Number(o.nodeId.split(':')[2])])
            ),
          });
        }
        const subDisplay = subIns.length >= 3 ? compressTruthTable(subRaw) : subRaw;
        subTables.push({
          title: `Table ${cIdx + 1}: ${subIns.map((i) => i.label).join(', ')} → ${c.outs
            .map((o) => o.label)
            .join(', ')}`,
          inputLabels: subIns.map((i) => i.label),
          outputLabels: c.outs.map((o) => o.label),
          rows: subDisplay,
          rawRowCount: subRaw.length,
        });
      });
    }
  }

  return {
    generatedAt: new Date().toLocaleString(),
    inputs,
    outputs,
    gates: finalGates,
    edges: finalEdges,
    requiredIcs,
    expressions,
    truthTable: {
      inputLabels,
      inputGroups,
      outputLabels,
      rows: displayRows,
      ...(subTables.length >= 2 ? { subTables } : {}),
      rawRowCount: rawRows.length,
      truncatedInputs,
      hasSequential,
    },
  };
}

/**
 * Preserves each unique combination of the leading group(s) (e.g. S0, S1)
 * and compresses only the trailing group's inputs (e.g. S3..S6) into don't-care
 * `'X'` cubes within each leading-group combination.
 */
function compressTruthTableByGroups(
  rawRows: { inputs: (0 | 1)[]; outputs: (0 | 1 | 'X')[] }[],
  inputGroups: string[][]
): TruthTableData['rows'] {
  const trailingLen = inputGroups[inputGroups.length - 1]?.length ?? 0;
  const prefixLen = (rawRows[0]?.inputs.length ?? 0) - trailingLen;
  if (prefixLen <= 0 || trailingLen <= 0) {
    return compressTruthTable(rawRows);
  }

  const buckets = new Map<
    string,
    { prefix: (0 | 1)[]; subRows: { inputs: (0 | 1)[]; outputs: (0 | 1 | 'X')[] }[] }
  >();

  for (const row of rawRows) {
    const prefix = row.inputs.slice(0, prefixLen);
    const key = prefix.join('');
    let b = buckets.get(key);
    if (!b) {
      b = { prefix, subRows: [] };
      buckets.set(key, b);
    }
    b.subRows.push({
      inputs: row.inputs.slice(prefixLen),
      outputs: row.outputs,
    });
  }

  const sortedKeys = Array.from(buckets.keys()).sort();
  const result: TruthTableData['rows'] = [];
  for (const key of sortedKeys) {
    const { prefix, subRows } = buckets.get(key)!;
    const compressedSub = compressTruthTable(subRows);
    for (const sub of compressedSub) {
      result.push({
        inputs: [...prefix, ...sub.inputs],
        outputs: sub.outputs,
      });
    }
  }
  return result;
}

/**
 * Collapses adjacent truth-table rows that produce identical outputs into
 * compact cubes with `'X'` (don't-care) inputs.
 */
function compressTruthTable(
  rawRows: { inputs: (0 | 1)[]; outputs: (0 | 1 | 'X')[] }[]
): TruthTableData['rows'] {
  if (rawRows.length <= 1) return rawRows;

  type Cube = { inputs: (0 | 1 | 'X')[]; outputs: (0 | 1 | 'X')[] };
  let cubes: Cube[] = rawRows.map((r) => ({
    inputs: [...r.inputs],
    outputs: [...r.outputs],
  }));

  const outputsEqual = (a: (0 | 1 | 'X')[], b: (0 | 1 | 'X')[]) =>
    a.length === b.length && a.every((v, i) => v === b[i]);

  let mergedAny = true;
  while (mergedAny) {
    mergedAny = false;
    const used = new Array<boolean>(cubes.length).fill(false);
    const next: Cube[] = [];

    for (let i = 0; i < cubes.length; i++) {
      if (used[i]) continue;
      let mergedWithJ = false;
      for (let j = i + 1; j < cubes.length; j++) {
        if (used[j] || !outputsEqual(cubes[i].outputs, cubes[j].outputs)) continue;
        let diffIdx = -1;
        let valid = true;
        for (let k = 0; k < cubes[i].inputs.length; k++) {
          const va = cubes[i].inputs[k];
          const vb = cubes[j].inputs[k];
          if (va !== vb) {
            if (va === 'X' || vb === 'X' || diffIdx !== -1) {
              valid = false;
              break;
            }
            diffIdx = k;
          }
        }
        if (valid && diffIdx !== -1) {
          const combined = [...cubes[i].inputs];
          combined[diffIdx] = 'X';
          next.push({ inputs: combined, outputs: cubes[i].outputs });
          used[i] = true;
          used[j] = true;
          mergedAny = true;
          mergedWithJ = true;
          break;
        }
      }
      if (!mergedWithJ) {
        next.push(cubes[i]);
        used[i] = true;
      }
    }
    cubes = next;
  }

  // Sort cleanly: 0 before 1 before X
  const rank = (v: 0 | 1 | 'X') => (v === 0 ? 0 : v === 1 ? 1 : 2);
  cubes.sort((a, b) => {
    for (let k = 0; k < a.inputs.length; k++) {
      const d = rank(a.inputs[k]) - rank(b.inputs[k]);
      if (d !== 0) return d;
    }
    return 0;
  });

  return cubes;
}

function synthesizeSopGateDiagram(
  inputs: AnalyzedPort[],
  outputs: AnalyzedPort[],
  expressions: BooleanExpressionResult[]
): { gates: AnalyzedGateNode[]; edges: CircuitAnalysisReport['edges'] } {
  const synGates: AnalyzedGateNode[] = [];
  const synEdges: CircuitAnalysisReport['edges'] = [];

  const inputByLabel = new Map<string, AnalyzedPort>();
  for (const inp of inputs) {
    inputByLabel.set(inp.label, inp);
  }

  // 1. Shared NOT gates for every negated input literal
  const notGateByLabel = new Map<string, AnalyzedGateNode>();
  for (const expr of expressions) {
    for (const term of expr.sopTerms) {
      for (const lit of term) {
        if (lit.negated && !notGateByLabel.has(lit.label)) {
          const src = inputByLabel.get(lit.label);
          if (!src) continue;
          const notGate: AnalyzedGateNode = {
            id: `SYN:NOT:${lit.label}`,
            kind: 'NOT',
            icInstanceId: 'SYN',
            icName: 'NOT',
            subLabel: 'NOT',
            inputPins: [
              { pin: 1, name: 'A', netRoot: src.netRoot, label: src.label },
            ],
            outputPins: [
              {
                pin: 2,
                name: 'Y',
                netRoot: `SYN_NET:NOT:${lit.label}`,
                label: `${lit.label}'`,
              },
            ],
            layer: 0,
          };
          notGateByLabel.set(lit.label, notGate);
          synGates.push(notGate);
          synEdges.push({
            fromId: `IN:${src.nodeId}`,
            fromPinIndex: 0,
            toId: notGate.id,
            toPinIndex: 0,
            netRoot: src.netRoot,
            label: src.label,
          });
        }
      }
    }
  }

  // Helper to resolve a literal's source node ID & netRoot
  const resolveLiteralSource = (lit: SopLiteral) => {
    if (lit.negated) {
      const ng = notGateByLabel.get(lit.label);
      if (ng) {
        return {
          fromId: ng.id,
          fromPinIndex: 0,
          netRoot: ng.outputPins[0].netRoot,
          label: ng.outputPins[0].label,
          layer: ng.layer,
        };
      }
    }
    const src = inputByLabel.get(lit.label);
    return {
      fromId: src ? `IN:${src.nodeId}` : `IN:${lit.label}`,
      fromPinIndex: 0,
      netRoot: src?.netRoot ?? lit.label,
      label: lit.label,
      layer: -1,
    };
  };

  let andCounter = 0;
  let orCounter = 0;

  for (let outIdx = 0; outIdx < expressions.length; outIdx++) {
    const expr = expressions[outIdx];
    const outPort = outputs[outIdx];
    if (!outPort || expr.sopTerms.length === 0) continue;

    const termSources: {
      fromId: string;
      fromPinIndex: number;
      netRoot: string;
      label: string;
      layer: number;
    }[] = [];

    for (const term of expr.sopTerms) {
      if (term.length === 1) {
        termSources.push(resolveLiteralSource(term[0]));
        continue;
      }

      // Split into chunks of at most 4 inputs (standard 74xx max AND gate fan-in is 4)
      const litSources = term.map(resolveLiteralSource);
      let currentSources = litSources;
      while (currentSources.length > 4) {
        const nextRound: typeof litSources = [];
        for (let i = 0; i < currentSources.length; i += 4) {
          const chunk = currentSources.slice(i, i + 4);
          if (chunk.length === 1) {
            nextRound.push(chunk[0]);
            continue;
          }
          andCounter++;
          const maxLayer = Math.max(...chunk.map((c) => c.layer));
          const gateId = `SYN:AND:${andCounter}`;
          const outNet = `SYN_NET:AND:${andCounter}`;
          const gate: AnalyzedGateNode = {
            id: gateId,
            kind: 'AND',
            icInstanceId: 'SYN',
            icName: 'AND',
            subLabel: 'AND',
            inputPins: chunk.map((c, idx) => ({
              pin: idx + 1,
              name: String.fromCharCode(65 + idx),
              netRoot: c.netRoot,
              label: c.label,
            })),
            outputPins: [{ pin: chunk.length + 1, name: 'Y', netRoot: outNet, label: `P${andCounter}` }],
            layer: maxLayer + 1,
          };
          synGates.push(gate);
          chunk.forEach((c, idx) => {
            synEdges.push({
              fromId: c.fromId,
              fromPinIndex: c.fromPinIndex,
              toId: gateId,
              toPinIndex: idx,
              netRoot: c.netRoot,
              label: c.label,
            });
          });
          nextRound.push({
            fromId: gateId,
            fromPinIndex: 0,
            netRoot: outNet,
            label: `P${andCounter}`,
            layer: gate.layer,
          });
        }
        currentSources = nextRound;
      }

      andCounter++;
      const maxLayer = Math.max(...currentSources.map((c) => c.layer));
      const gateId = `SYN:AND:${andCounter}`;
      const outNet = `SYN_NET:AND:${andCounter}`;
      const andGate: AnalyzedGateNode = {
        id: gateId,
        kind: 'AND',
        icInstanceId: 'SYN',
        icName: 'AND',
        subLabel: 'AND',
        inputPins: currentSources.map((c, idx) => ({
          pin: idx + 1,
          name: String.fromCharCode(65 + idx),
          netRoot: c.netRoot,
          label: c.label,
        })),
        outputPins: [{ pin: currentSources.length + 1, name: 'Y', netRoot: outNet, label: `P${andCounter}` }],
        layer: maxLayer + 1,
      };
      synGates.push(andGate);
      currentSources.forEach((c, idx) => {
        synEdges.push({
          fromId: c.fromId,
          fromPinIndex: c.fromPinIndex,
          toId: gateId,
          toPinIndex: idx,
          netRoot: c.netRoot,
          label: c.label,
        });
      });
      termSources.push({
        fromId: gateId,
        fromPinIndex: 0,
        netRoot: outNet,
        label: `P${andCounter}`,
        layer: andGate.layer,
      });
    }

    if (termSources.length === 1) {
      const only = termSources[0];
      synEdges.push({
        fromId: only.fromId,
        fromPinIndex: only.fromPinIndex,
        toId: `OUT:${outPort.nodeId}`,
        toPinIndex: 0,
        netRoot: outPort.netRoot,
        label: outPort.label,
      });
    } else if (termSources.length >= 2) {
      // Cascade into balanced 2-input OR gates (matching standard 74LS32 Quad 2-Input OR)
      let currentOrLayer = termSources;
      while (currentOrLayer.length > 1) {
        const nextOrLayer: typeof termSources = [];
        for (let i = 0; i < currentOrLayer.length; i += 2) {
          if (i + 1 >= currentOrLayer.length) {
            nextOrLayer.push(currentOrLayer[i]);
            continue;
          }
          const left = currentOrLayer[i];
          const right = currentOrLayer[i + 1];
          orCounter++;
          const orId = `SYN:OR:${orCounter}`;
          const isFinal = currentOrLayer.length === 2 && nextOrLayer.length === 0;
          const outNet = isFinal ? outPort.netRoot : `SYN_NET:OR:${orCounter}`;
          const outLbl = isFinal ? outPort.label : `OR${orCounter}`;
          const orGate: AnalyzedGateNode = {
            id: orId,
            kind: 'OR',
            icInstanceId: 'SYN',
            icName: 'OR',
            subLabel: 'OR',
            inputPins: [
              { pin: 1, name: 'A', netRoot: left.netRoot, label: left.label },
              { pin: 2, name: 'B', netRoot: right.netRoot, label: right.label },
            ],
            outputPins: [{ pin: 3, name: 'Y', netRoot: outNet, label: outLbl }],
            layer: Math.max(left.layer, right.layer) + 1,
          };
          synGates.push(orGate);
          synEdges.push(
            {
              fromId: left.fromId,
              fromPinIndex: left.fromPinIndex,
              toId: orId,
              toPinIndex: 0,
              netRoot: left.netRoot,
              label: left.label,
            },
            {
              fromId: right.fromId,
              fromPinIndex: right.fromPinIndex,
              toId: orId,
              toPinIndex: 1,
              netRoot: right.netRoot,
              label: right.label,
            }
          );
          nextOrLayer.push({
            fromId: orId,
            fromPinIndex: 0,
            netRoot: outNet,
            label: outLbl,
            layer: orGate.layer,
          });
        }
        currentOrLayer = nextOrLayer;
      }

      const finalOr = currentOrLayer[0];
      synEdges.push({
        fromId: finalOr.fromId,
        fromPinIndex: finalOr.fromPinIndex,
        toId: `OUT:${outPort.nodeId}`,
        toPinIndex: 0,
        netRoot: outPort.netRoot,
        label: outPort.label,
      });
    }
  }

  return { gates: synGates, edges: synEdges };
}

function computeRequiredIcs(
  gates: AnalyzedGateNode[],
  sequentialIcIds: string[]
): AnalyzedIcRequirement[] {
  const counts = new Map<string, { gatesUsed: number; gatesPerIc: number }>();

  const addGateCount = (icId: string, used: number, perIc: number) => {
    const prev = counts.get(icId);
    if (prev) {
      prev.gatesUsed += used;
    } else {
      counts.set(icId, { gatesUsed: used, gatesPerIc: perIc });
    }
  };

  for (const g of gates) {
    const nIn = g.inputPins.length;
    switch (g.kind) {
      case 'NOT':
        addGateCount('7404', 1, 6);
        break;
      case 'AND':
        if (nIn <= 2) addGateCount('7408', 1, 4);
        else if (nIn === 3) addGateCount('7411', 1, 3);
        else addGateCount('7421', Math.ceil((nIn - 1) / 3), 2);
        break;
      case 'OR':
        // Standard 7432 is Quad 2-input OR; an N-input OR takes (N - 1) 2-input OR gates
        addGateCount('7432', Math.max(1, nIn - 1), 4);
        break;
      case 'NAND':
        if (nIn <= 2) addGateCount('7400', 1, 4);
        else if (nIn === 3) addGateCount('7410', 1, 3);
        else addGateCount('7420', 1, 2);
        break;
      case 'NOR':
        if (nIn <= 2) addGateCount('7402', 1, 4);
        else addGateCount('7427', 1, 3);
        break;
      case 'XOR':
        addGateCount('7486', Math.max(1, nIn - 1), 4);
        break;
      default:
        break;
    }
  }

  for (const seqId of sequentialIcIds) {
    addGateCount(seqId, 1, 1);
  }

  const result: AnalyzedIcRequirement[] = [];
  for (const [icId, info] of counts.entries()) {
    const def = getIcDefinition(icId);
    if (!def) continue;
    result.push({
      icId,
      ic: def,
      quantity: Math.ceil(info.gatesUsed / info.gatesPerIc),
      gatesUsed: info.gatesUsed,
      purpose: def.title,
    });
  }

  return result;
}
