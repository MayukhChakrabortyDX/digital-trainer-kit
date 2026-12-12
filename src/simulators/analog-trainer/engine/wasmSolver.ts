import type { JumperWire } from '../../ic-trainer/types/trainer';
import type { FunctionGeneratorConfig, WaveformType } from '../components/FunctionGeneratorInstrument';
import type { PowerSupplyConfig } from '../components/PowerSupplyInstrument';
import type { PlacedAnalogComponent } from '../types/analog';
import {
  BATTERY_VOLTS,
  CAPACITANCE_FARADS,
  DIODE_VF,
  RESISTANCE_OHMS,
  UnionFind,
  analogPinToNodeId,
  isValidAnalogHole,
  normalizeAnalogNode,
  solveAnalogDcCircuit,
} from './analogSolver';
import type { ScopeChannelTrace, ScopeConfig } from './oscilloscopeEngine';
import wasmUrl from './analog_solver.wasm?url';

export type DcSolveResult = ReturnType<typeof solveAnalogDcCircuit>;

interface AnalogSolverWasmExports {
  memory: WebAssembly.Memory;
  alloc_f64: (len: number) => number;
  alloc_i32: (len: number) => number;
  solve_dc_wasm: (
    nNodes: number,
    compCount: number,
    compKindsPtr: number,
    compAPtr: number,
    compBPtr: number,
    compCPtr: number,
    compValPtr: number,
    compExtraPtr: number,
    srcCount: number,
    srcPosPtr: number,
    srcNegPtr: number,
    srcVoltsPtr: number,
    srcRintPtr: number,
    outVoltagesPtr: number
  ) => number;
  solve_transient_wasm: (
    nNodes: number,
    compCount: number,
    compKindsPtr: number,
    compAPtr: number,
    compBPtr: number,
    compCPtr: number,
    compValPtr: number,
    compExtraPtr: number,
    dcSrcCount: number,
    dcPosPtr: number,
    dcNegPtr: number,
    dcVoltsPtr: number,
    dcRintPtr: number,
    acSrcCount: number,
    acPosPtr: number,
    acNegPtr: number,
    acWavePtr: number,
    acFreqPtr: number,
    acAmpPtr: number,
    acDcPtr: number,
    acDutyPtr: number,
    acRintPtr: number,
    warmupSteps: number,
    warmupDt: number,
    sampleSteps: number,
    sampleDt: number,
    phaseShiftSec: number,
    ch1Idx: number,
    ch1GndIdx: number,
    ch2Idx: number,
    ch2GndIdx: number,
    outCh1Ptr: number,
    outCh2Ptr: number
  ) => number;
}

const MAX_NODES = 128;
const MAX_COMPS = 128;
const MAX_DC_SRCS = 16;
const MAX_AC_SRCS = 4;
const MAX_SAMPLES = 128;

const KIND_RESISTOR = 0;
const KIND_CAPACITOR = 1;
const KIND_DIODE = 2;
const KIND_BATTERY = 3;
const KIND_NPN = 4;
const KIND_PNP = 5;
const KIND_TRANSFORMER = 6;

const WAVE_CODE: Record<WaveformType, number> = {
  SINE: 0,
  SQUARE: 1,
  TRIANGLE: 2,
  SAWTOOTH: 3,
  PULSE: 4,
  NOISE: 5,
};

interface WasmScratch {
  exports: AnalogSolverWasmExports;
  compKindsPtr: number;
  compAPtr: number;
  compBPtr: number;
  compCPtr: number;
  compValPtr: number;
  compExtraPtr: number;
  dcPosPtr: number;
  dcNegPtr: number;
  dcVoltsPtr: number;
  dcRintPtr: number;
  acPosPtr: number;
  acNegPtr: number;
  acWavePtr: number;
  acFreqPtr: number;
  acAmpPtr: number;
  acDcPtr: number;
  acDutyPtr: number;
  acRintPtr: number;
  outVoltagesPtr: number;
  outCh1Ptr: number;
  outCh2Ptr: number;
}

let scratch: WasmScratch | null = null;
let initPromise: Promise<boolean> | null = null;

function setupScratch(instance: WebAssembly.Instance): boolean {
  const exports = instance.exports as unknown as AnalogSolverWasmExports;
  if (
    !exports ||
    !exports.memory ||
    typeof exports.alloc_f64 !== 'function' ||
    typeof exports.alloc_i32 !== 'function' ||
    typeof exports.solve_dc_wasm !== 'function' ||
    typeof exports.solve_transient_wasm !== 'function'
  ) {
    return false;
  }

  scratch = {
    exports,
    compKindsPtr: exports.alloc_i32(MAX_COMPS),
    compAPtr: exports.alloc_i32(MAX_COMPS),
    compBPtr: exports.alloc_i32(MAX_COMPS),
    compCPtr: exports.alloc_i32(MAX_COMPS),
    compValPtr: exports.alloc_f64(MAX_COMPS),
    compExtraPtr: exports.alloc_f64(MAX_COMPS),
    dcPosPtr: exports.alloc_i32(MAX_DC_SRCS),
    dcNegPtr: exports.alloc_i32(MAX_DC_SRCS),
    dcVoltsPtr: exports.alloc_f64(MAX_DC_SRCS),
    dcRintPtr: exports.alloc_f64(MAX_DC_SRCS),
    acPosPtr: exports.alloc_i32(MAX_AC_SRCS),
    acNegPtr: exports.alloc_i32(MAX_AC_SRCS),
    acWavePtr: exports.alloc_i32(MAX_AC_SRCS),
    acFreqPtr: exports.alloc_f64(MAX_AC_SRCS),
    acAmpPtr: exports.alloc_f64(MAX_AC_SRCS),
    acDcPtr: exports.alloc_f64(MAX_AC_SRCS),
    acDutyPtr: exports.alloc_f64(MAX_AC_SRCS),
    acRintPtr: exports.alloc_f64(MAX_AC_SRCS),
    outVoltagesPtr: exports.alloc_f64(MAX_NODES),
    outCh1Ptr: exports.alloc_f64(MAX_SAMPLES),
    outCh2Ptr: exports.alloc_f64(MAX_SAMPLES),
  };
  return true;
}

export function isWasmSolverReady(): boolean {
  return scratch !== null;
}

export async function initWasmSolverFromBytes(bytes: BufferSource): Promise<boolean> {
  if (scratch) return true;
  try {
    const result = await WebAssembly.instantiate(bytes, {});
    return setupScratch(result.instance);
  } catch {
    return false;
  }
}

export async function initWasmSolver(): Promise<boolean> {
  if (scratch) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      if (typeof fetch !== 'function') return false;
      const response = await fetch(wasmUrl);
      if (!response.ok) return false;
      if (typeof WebAssembly.instantiateStreaming === 'function') {
        try {
          const streamed = await WebAssembly.instantiateStreaming(response.clone(), {});
          return setupScratch(streamed.instance);
        } catch {
          // Fall back to ArrayBuffer if server MIME type is not application/wasm
        }
      }
      const bytes = await response.arrayBuffer();
      return await initWasmSolverFromBytes(bytes);
    } catch {
      return false;
    }
  })();

  return initPromise;
}

interface NetlistPacking {
  nNodes: number;
  groundRoot: string | null;
  uf: UnionFind;
  rootToIdx: Map<string, number>;
  compCount: number;
  dcSrcCount: number;
  acSrcCount: number;
  psuSources: {
    unit: 1 | 2;
    ch: 1 | 2;
    posIdx: number;
    negIdx: number;
    volts: number;
    rint: number;
    limit: number;
    ocp: boolean;
  }[];
  ledRefs: { id: string; aIdx: number; cIdx: number; vf: number }[];
  shortWarning: string | null;
}

function packNetlist(
  ws: WasmScratch,
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  fg: FunctionGeneratorConfig,
  psu: PowerSupplyConfig,
  fg2?: FunctionGeneratorConfig,
  psu2?: PowerSupplyConfig,
  extraHoles: (string | null | undefined)[] = [],
  extraShunt?: { a: string; b: string; ohms: number }
): NetlistPacking | null {
  const buf = ws.exports.memory.buffer;
  const compKinds = new Int32Array(buf, ws.compKindsPtr, MAX_COMPS);
  const compA = new Int32Array(buf, ws.compAPtr, MAX_COMPS);
  const compB = new Int32Array(buf, ws.compBPtr, MAX_COMPS);
  const compC = new Int32Array(buf, ws.compCPtr, MAX_COMPS);
  const compVal = new Float64Array(buf, ws.compValPtr, MAX_COMPS);
  const compExtra = new Float64Array(buf, ws.compExtraPtr, MAX_COMPS);

  const dcPos = new Int32Array(buf, ws.dcPosPtr, MAX_DC_SRCS);
  const dcNeg = new Int32Array(buf, ws.dcNegPtr, MAX_DC_SRCS);
  const dcVolts = new Float64Array(buf, ws.dcVoltsPtr, MAX_DC_SRCS);
  const dcRint = new Float64Array(buf, ws.dcRintPtr, MAX_DC_SRCS);

  const acPos = new Int32Array(buf, ws.acPosPtr, MAX_AC_SRCS);
  const acNeg = new Int32Array(buf, ws.acNegPtr, MAX_AC_SRCS);
  const acWave = new Int32Array(buf, ws.acWavePtr, MAX_AC_SRCS);
  const acFreq = new Float64Array(buf, ws.acFreqPtr, MAX_AC_SRCS);
  const acAmp = new Float64Array(buf, ws.acAmpPtr, MAX_AC_SRCS);
  const acDc = new Float64Array(buf, ws.acDcPtr, MAX_AC_SRCS);
  const acDuty = new Float64Array(buf, ws.acDutyPtr, MAX_AC_SRCS);
  const acRint = new Float64Array(buf, ws.acRintPtr, MAX_AC_SRCS);

  const uf = new UnionFind();
  for (const w of wires) {
    if (isValidAnalogHole(w.from) && isValidAnalogHole(w.to)) {
      uf.union(normalizeAnalogNode(w.from), normalizeAnalogNode(w.to));
    }
  }

  const rootToIdx = new Map<string, number>();
  // Pick ground reference (-1 in Rust MNA); all other roots get 0 .. nNodes - 1
  let groundRoot: string | null = null;
  let nNodes = 0;
  const getIdx = (root: string): number => {
    if (root === groundRoot) return -1;
    const existing = rootToIdx.get(root);
    if (existing !== undefined) return existing;
    if (nNodes >= MAX_NODES) return -1;
    const idx = nNodes++;
    rootToIdx.set(root, idx);
    return idx;
  };

  const ensureNode = (hole: string | null | undefined): { idx: number; ok: boolean } => {
    if (!hole || !isValidAnalogHole(hole)) return { idx: -1, ok: false };
    const root = uf.find(normalizeAnalogNode(hole));
    if (groundRoot === null) {
      groundRoot = root;
      return { idx: -1, ok: true };
    }
    if (root === groundRoot) return { idx: -1, ok: true };
    const idx = getIdx(root);
    return { idx, ok: idx >= 0 };
  };

  const gndCandidates: (string | null | undefined)[] = [
    fg.outputOn ? fg.gndHole : null,
    fg2?.outputOn ? fg2.gndHole : null,
    psu.powerOn && psu.outputOn ? psu.ch1NegHole : null,
    psu.powerOn && psu.outputOn ? psu.ch2NegHole : null,
    psu2?.powerOn && psu2?.outputOn ? psu2.ch1NegHole : null,
    psu2?.powerOn && psu2?.outputOn ? psu2.ch2NegHole : null,
  ];
  for (const comp of components) {
    if (BATTERY_VOLTS[comp.defId] !== undefined && comp.pins.length >= 2) {
      gndCandidates.push(analogPinToNodeId(comp.pins[1]));
    }
  }
  for (const cand of gndCandidates) {
    if (cand && isValidAnalogHole(cand)) {
      ensureNode(cand);
      break;
    }
  }

  let compCount = 0;
  const ledRefs: { id: string; aIdx: number; cIdx: number; vf: number }[] = [];

  for (const comp of components) {
    if (compCount >= MAX_COMPS) break;
    if (comp.pins.length < 2) continue;

    const aHole = analogPinToNodeId(comp.pins[0]);
    const bHole = analogPinToNodeId(comp.pins[1]);
    const aRes = ensureNode(aHole);
    const bRes = ensureNode(bHole);
    if (!aRes.ok || !bRes.ok) continue;
    const aIdx = aRes.idx;
    const bIdx = bRes.idx;

    if (RESISTANCE_OHMS[comp.defId] !== undefined) {
      compKinds[compCount] = KIND_RESISTOR;
      compA[compCount] = aIdx;
      compB[compCount] = bIdx;
      compC[compCount] = 0;
      compVal[compCount] = RESISTANCE_OHMS[comp.defId];
      compExtra[compCount] = 0;
      compCount++;
    } else if (CAPACITANCE_FARADS[comp.defId] !== undefined) {
      compKinds[compCount] = KIND_CAPACITOR;
      compA[compCount] = aIdx;
      compB[compCount] = bIdx;
      compC[compCount] = 0;
      compVal[compCount] = CAPACITANCE_FARADS[comp.defId];
      compExtra[compCount] = 0;
      compCount++;
    } else if (DIODE_VF[comp.defId] !== undefined) {
      const vf = DIODE_VF[comp.defId];
      compKinds[compCount] = KIND_DIODE;
      compA[compCount] = aIdx;
      compB[compCount] = bIdx;
      compC[compCount] = 0;
      compVal[compCount] = vf;
      compExtra[compCount] = comp.defId === 'd-zener' ? 5.1 : 0;
      compCount++;
      if (comp.defId.startsWith('led-')) {
        ledRefs.push({ id: comp.id, aIdx, cIdx: bIdx, vf });
      }
    } else if (BATTERY_VOLTS[comp.defId] !== undefined) {
      compKinds[compCount] = KIND_BATTERY;
      compA[compCount] = aIdx;
      compB[compCount] = bIdx;
      compC[compCount] = 0;
      compVal[compCount] = BATTERY_VOLTS[comp.defId];
      compExtra[compCount] = 0.5;
      compCount++;
    } else if ((comp.defId === 'q-2n2222' || comp.defId === 'q-2n2907') && comp.pins.length >= 3) {
      const cRes = ensureNode(analogPinToNodeId(comp.pins[2]));
      if (!cRes.ok) continue;
      compKinds[compCount] = comp.defId === 'q-2n2222' ? KIND_NPN : KIND_PNP;
      compA[compCount] = aIdx; // Emitter
      compB[compCount] = bIdx; // Base
      compC[compCount] = cRes.idx; // Collector
      compVal[compCount] = 100;
      compExtra[compCount] = 0;
      compCount++;
    } else if (comp.defId === 'xfmr-adj' && comp.pins.length >= 4) {
      const sPosRes = ensureNode(analogPinToNodeId(comp.pins[2]));
      const sNegRes = ensureNode(analogPinToNodeId(comp.pins[3]));
      if (!sPosRes.ok || !sNegRes.ok) continue;
      const n1 = Math.max(1, comp.turnsRatio?.n1 ?? 100);
      const n2 = Math.max(1, comp.turnsRatio?.n2 ?? 100);
      compKinds[compCount] = KIND_TRANSFORMER;
      compA[compCount] = aIdx; // P+
      compB[compCount] = bIdx; // P-
      compC[compCount] = (((sNegRes.idx + 1) & 0xffff) << 16) | ((sPosRes.idx + 1) & 0xffff);
      compVal[compCount] = n2 / n1;
      compExtra[compCount] = 0;
      compCount++;
    }
  }

  let dcSrcCount = 0;
  let acSrcCount = 0;
  let shortWarning: string | null = null;
  const psuSources: NetlistPacking['psuSources'] = [];

  const addPsu = (unit: 1 | 2, cfg?: PowerSupplyConfig) => {
    if (!cfg || !cfg.powerOn || !cfg.outputOn) return;
    const channels: Array<{
      ch: 1 | 2;
      posHole: string | null;
      negHole: string | null;
      volts: number;
      limit: number;
    }> = [
      { ch: 1, posHole: cfg.ch1PosHole, negHole: cfg.ch1NegHole, volts: cfg.ch1Volts, limit: cfg.ch1CurrentLimit },
      { ch: 2, posHole: cfg.ch2PosHole, negHole: cfg.ch2NegHole, volts: cfg.ch2Volts, limit: cfg.ch2CurrentLimit },
    ];
    for (const c of channels) {
      if (dcSrcCount >= MAX_DC_SRCS) break;
      if (!c.posHole || !c.negHole) continue;
      const pRes = ensureNode(c.posHole);
      const nRes = ensureNode(c.negHole);
      if (!pRes.ok || !nRes.ok) continue;
      const pIdx = pRes.idx;
      const nIdx = nRes.idx;
      if (pIdx === nIdx && c.volts > 0.01) {
        shortWarning = `PSU ${unit === 2 ? '#2 ' : ''}CH${c.ch} shorted (+ and - on same node)!`;
      }
      const rint = 0.05;
      dcPos[dcSrcCount] = pIdx;
      dcNeg[dcSrcCount] = nIdx;
      dcVolts[dcSrcCount] = c.volts;
      dcRint[dcSrcCount] = rint;
      dcSrcCount++;
      psuSources.push({
        unit,
        ch: c.ch,
        posIdx: pIdx,
        negIdx: nIdx,
        volts: c.volts,
        rint,
        limit: c.limit,
        ocp: cfg.ocpEnabled,
      });
    }
  };

  addPsu(1, psu);
  addPsu(2, psu2);

  const addFg = (cfg?: FunctionGeneratorConfig) => {
    if (!cfg || !cfg.outputOn || !cfg.outHole || !cfg.gndHole) return;
    const pRes = ensureNode(cfg.outHole);
    const nRes = ensureNode(cfg.gndHole);
    if (!pRes.ok || !nRes.ok) return;
    if (acSrcCount < MAX_AC_SRCS) {
      acPos[acSrcCount] = pRes.idx;
      acNeg[acSrcCount] = nRes.idx;
      acWave[acSrcCount] = WAVE_CODE[cfg.waveform] ?? 0;
      acFreq[acSrcCount] = cfg.frequencyHz;
      acAmp[acSrcCount] = cfg.amplitudeVpp * 0.5;
      acDc[acSrcCount] = cfg.dcOffsetV;
      acDuty[acSrcCount] = cfg.dutyPercent;
      acRint[acSrcCount] = cfg.load50Ohm ? 50 : 0.1;
      acSrcCount++;
    }
  };

  addFg(fg);
  addFg(fg2);

  for (const h of extraHoles) {
    ensureNode(h);
  }

  if (extraShunt && compCount < MAX_COMPS && extraShunt.ohms > 0) {
    const sa = ensureNode(extraShunt.a);
    const sb = ensureNode(extraShunt.b);
    if (sa.ok && sb.ok && sa.idx !== sb.idx) {
      compKinds[compCount] = KIND_RESISTOR;
      compA[compCount] = sa.idx;
      compB[compCount] = sb.idx;
      compC[compCount] = 0;
      compVal[compCount] = extraShunt.ohms;
      compExtra[compCount] = 0;
      compCount++;
    }
  }

  return {
    nNodes,
    groundRoot,
    uf,
    rootToIdx,
    compCount,
    dcSrcCount,
    acSrcCount,
    psuSources,
    ledRefs,
    shortWarning,
  };
}

export function solveDcWasm(
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  fg: FunctionGeneratorConfig,
  psu: PowerSupplyConfig,
  fg2?: FunctionGeneratorConfig,
  psu2?: PowerSupplyConfig,
  extraShunt?: { a: string; b: string; ohms: number }
): DcSolveResult | null {
  if (!scratch) return null;
  const ws = scratch;

  const packed = packNetlist(ws, components, wires, fg, psu, fg2, psu2, [], extraShunt);
  if (!packed) return null;

  const { nNodes, groundRoot, uf, rootToIdx, compCount, dcSrcCount, acSrcCount, psuSources, ledRefs } = packed;
  if (nNodes === 0) {
    const emptyVoltages: Record<string, number> = {};
    if (groundRoot) emptyVoltages[groundRoot] = 0;
    return {
      nodeVoltages: emptyVoltages,
      getNodeVoltage: () => 0,
      ledGlows: {},
      psuCh1Amps: 0,
      psuCh2Amps: 0,
      extraPsuAmps: [{ ch1: 0, ch2: 0 }],
      shortWarning: null,
    };
  }

  // In DC mode, include active FGs as DC sources equal to their DC offset
  const buf = ws.exports.memory.buffer;
  const dcPos = new Int32Array(buf, ws.dcPosPtr, MAX_DC_SRCS);
  const dcNeg = new Int32Array(buf, ws.dcNegPtr, MAX_DC_SRCS);
  const dcVolts = new Float64Array(buf, ws.dcVoltsPtr, MAX_DC_SRCS);
  const dcRint = new Float64Array(buf, ws.dcRintPtr, MAX_DC_SRCS);
  const acPos = new Int32Array(buf, ws.acPosPtr, MAX_AC_SRCS);
  const acNeg = new Int32Array(buf, ws.acNegPtr, MAX_AC_SRCS);
  const acDc = new Float64Array(buf, ws.acDcPtr, MAX_AC_SRCS);
  const acRint = new Float64Array(buf, ws.acRintPtr, MAX_AC_SRCS);

  let totalDcSrcs = dcSrcCount;
  for (let i = 0; i < acSrcCount && totalDcSrcs < MAX_DC_SRCS; i++) {
    dcPos[totalDcSrcs] = acPos[i];
    dcNeg[totalDcSrcs] = acNeg[i];
    dcVolts[totalDcSrcs] = acDc[i];
    dcRint[totalDcSrcs] = acRint[i];
    totalDcSrcs++;
  }

  const ok = ws.exports.solve_dc_wasm(
    nNodes,
    compCount,
    ws.compKindsPtr,
    ws.compAPtr,
    ws.compBPtr,
    ws.compCPtr,
    ws.compValPtr,
    ws.compExtraPtr,
    totalDcSrcs,
    ws.dcPosPtr,
    ws.dcNegPtr,
    ws.dcVoltsPtr,
    ws.dcRintPtr,
    ws.outVoltagesPtr
  );

  if (!ok) return null;

  const voltages = new Float64Array(ws.exports.memory.buffer, ws.outVoltagesPtr, nNodes);
  const vAt = (idx: number): number => (idx >= 0 && idx < nNodes ? voltages[idx] : 0);

  const nodeVoltages: Record<string, number> = {};
  if (groundRoot) {
    nodeVoltages[groundRoot] = 0;
  }
  for (const [root, idx] of rootToIdx) {
    nodeVoltages[root] = vAt(idx);
  }
  for (const w of wires) {
    if (isValidAnalogHole(w.from)) {
      const k = normalizeAnalogNode(w.from);
      const r = uf.find(k);
      nodeVoltages[k] = r === groundRoot ? 0 : vAt(rootToIdx.get(r) ?? -1);
    }
    if (isValidAnalogHole(w.to)) {
      const k = normalizeAnalogNode(w.to);
      const r = uf.find(k);
      nodeVoltages[k] = r === groundRoot ? 0 : vAt(rootToIdx.get(r) ?? -1);
    }
  }

  let psuCh1Amps = 0;
  let psuCh2Amps = 0;
  let psu2Ch1Amps = 0;
  let psu2Ch2Amps = 0;
  let shortWarning = packed.shortWarning;

  for (const s of psuSources) {
    const dv = vAt(s.posIdx) - vAt(s.negIdx);
    const amps = Math.max(0, (s.volts - dv) / s.rint);
    if (s.ocp && amps > s.limit && !shortWarning) {
      shortWarning = `PSU ${s.unit === 2 ? '#2 ' : ''}CH${s.ch} over-current (${amps.toFixed(2)}A > ${s.limit.toFixed(2)}A)`;
    }
    if (s.unit === 1 && s.ch === 1) psuCh1Amps = amps;
    else if (s.unit === 1 && s.ch === 2) psuCh2Amps = amps;
    else if (s.unit === 2 && s.ch === 1) psu2Ch1Amps = amps;
    else if (s.unit === 2 && s.ch === 2) psu2Ch2Amps = amps;
  }

  const ledGlows: Record<string, number> = {};
  for (const led of ledRefs) {
    const vd = vAt(led.aIdx) - vAt(led.cIdx);
    const glow = Math.min(1, Math.max(0, (vd - led.vf * 0.72) / (led.vf * 0.35)));
    ledGlows[led.id] = glow;
  }

  return {
    nodeVoltages,
    getNodeVoltage: (hole: string): number => {
      if (!isValidAnalogHole(hole)) return 0;
      const r = uf.find(normalizeAnalogNode(hole));
      return r === groundRoot ? 0 : vAt(rootToIdx.get(r) ?? -1);
    },
    ledGlows,
    psuCh1Amps,
    psuCh2Amps,
    extraPsuAmps: [{ ch1: psu2Ch1Amps, ch2: psu2Ch2Amps }],
    shortWarning,
  };
}

function summarizeTrace(samples: number[], totalWindowSec: number): ScopeChannelTrace {
  let vmax = -Infinity;
  let vmin = Infinity;
  let sum = 0;
  for (const v of samples) {
    if (v > vmax) vmax = v;
    if (v < vmin) vmin = v;
    sum += v;
  }
  if (!Number.isFinite(vmax)) vmax = 0;
  if (!Number.isFinite(vmin)) vmin = 0;
  const vavg = samples.length > 0 ? sum / samples.length : 0;
  const vpp = Math.max(0, vmax - vmin);

  // Estimate frequency via rising crossings across midpoint
  let freqHz = 0;
  if (vpp > 0.05 && samples.length >= 4) {
    const mid = (vmax + vmin) * 0.5;
    const crossings: number[] = [];
    for (let i = 1; i < samples.length; i++) {
      if (samples[i - 1] < mid && samples[i] >= mid) {
        const frac = (mid - samples[i - 1]) / (samples[i] - samples[i - 1] || 1);
        crossings.push(i - 1 + frac);
      }
    }
    if (crossings.length >= 2) {
      const avgPeriodSamples =
        (crossings[crossings.length - 1] - crossings[0]) / (crossings.length - 1);
      const dt = totalWindowSec / samples.length;
      if (avgPeriodSamples * dt > 0) {
        freqHz = 1 / (avgPeriodSamples * dt);
      }
    }
  }

  return {
    samples,
    vpp,
    vmax,
    vmin,
    vavg,
    freqHz,
  };
}

function applyCoupling(
  samples: number[],
  coupling: 'DC' | 'AC' | 'GND',
  enabled: boolean,
  totalWindowSec: number
): ScopeChannelTrace {
  if (!enabled || coupling === 'GND') {
    return {
      samples: Array(samples.length).fill(0),
      vpp: 0,
      vmax: 0,
      vmin: 0,
      vavg: 0,
      freqHz: 0,
    };
  }
  const trace = summarizeTrace(samples, totalWindowSec);
  if (coupling === 'AC') {
    const dc = trace.vavg;
    return {
      ...trace,
      samples: trace.samples.map((v) => v - dc),
      vmax: trace.vmax - dc,
      vmin: trace.vmin - dc,
      vavg: 0,
    };
  }
  return trace;
}

export function solveTransientWasm(
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  fg: FunctionGeneratorConfig,
  psu: PowerSupplyConfig,
  config: ScopeConfig,
  phaseShiftSec: number,
  fg2?: FunctionGeneratorConfig,
  psu2?: PowerSupplyConfig,
  extraShunt?: { a: string; b: string; ohms: number }
): { ch1Trace: ScopeChannelTrace; ch2Trace: ScopeChannelTrace } | null {
  if (!scratch) return null;
  const ws = scratch;

  const ch1Probe = config.ch1.enabled && config.ch1.coupling !== 'GND' ? config.ch1.probeHole : null;
  const ch2Probe = config.ch2.enabled && config.ch2.coupling !== 'GND' ? config.ch2.probeHole : null;
  const ch1GndProbe = config.ch1.gndHole ?? null;
  const ch2GndProbe = config.ch2.gndHole ?? null;

  const packed = packNetlist(
    ws,
    components,
    wires,
    fg,
    psu,
    fg2,
    psu2,
    [ch1Probe, ch2Probe, ch1GndProbe, ch2GndProbe],
    extraShunt
  );
  if (!packed) return null;

  const lookupProbe = (hole: string | null): { idx: number; connected: boolean } => {
    if (!hole || !isValidAnalogHole(hole)) return { idx: -1, connected: false };
    const root = packed.uf.find(normalizeAnalogNode(hole));
    if (root === packed.groundRoot) return { idx: -1, connected: true };
    const idx = packed.rootToIdx.get(root);
    return idx !== undefined ? { idx, connected: true } : { idx: -1, connected: false };
  };

  const ch1P = lookupProbe(ch1Probe);
  const ch2P = lookupProbe(ch2Probe);
  const ch1G = lookupProbe(ch1GndProbe);
  const ch2G = lookupProbe(ch2GndProbe);
  const ch1Idx = ch1P.idx;
  const ch2Idx = ch2P.idx;
  const ch1GndIdx = ch1G.idx;
  const ch2GndIdx = ch2G.idx;

  const sampleSteps = 120;
  const totalWindowSec = Math.max(1e-7, config.timePerDivSec * 10);
  const sampleDt = totalWindowSec / sampleSteps;

  // Warm up for at least 3 cycles of active FG with >=20 steps per cycle to prevent aliasing
  const activeFreq =
    fg.outputOn && fg.frequencyHz > 0
      ? fg.frequencyHz
      : fg2?.outputOn && fg2.frequencyHz > 0
      ? fg2.frequencyHz
      : 1000;
  const minWarmupSec = Math.max(totalWindowSec * 2, 3 / Math.max(1, activeFreq));
  const warmupSteps = Math.min(4000, Math.max(240, Math.ceil(minWarmupSec * 20 * activeFreq)));
  const warmupDt = minWarmupSec / warmupSteps;

  const ok = ws.exports.solve_transient_wasm(
    packed.nNodes,
    packed.compCount,
    ws.compKindsPtr,
    ws.compAPtr,
    ws.compBPtr,
    ws.compCPtr,
    ws.compValPtr,
    ws.compExtraPtr,
    packed.dcSrcCount,
    ws.dcPosPtr,
    ws.dcNegPtr,
    ws.dcVoltsPtr,
    ws.dcRintPtr,
    packed.acSrcCount,
    ws.acPosPtr,
    ws.acNegPtr,
    ws.acWavePtr,
    ws.acFreqPtr,
    ws.acAmpPtr,
    ws.acDcPtr,
    ws.acDutyPtr,
    ws.acRintPtr,
    warmupSteps,
    warmupDt,
    sampleSteps,
    sampleDt,
    phaseShiftSec,
    ch1Idx,
    ch1GndIdx,
    ch2Idx,
    ch2GndIdx,
    ws.outCh1Ptr,
    ws.outCh2Ptr
  );

  if (!ok) return null;

  const buf = ws.exports.memory.buffer;
  const ch1Arr = Array.from(new Float64Array(buf, ws.outCh1Ptr, sampleSteps));
  const ch2Arr = Array.from(new Float64Array(buf, ws.outCh2Ptr, sampleSteps));

  const ch1Trace = ch1P.connected
    ? applyCoupling(ch1Arr, config.ch1.coupling, config.ch1.enabled, totalWindowSec)
    : { samples: Array(sampleSteps).fill(0), vpp: 0, vmax: 0, vmin: 0, vavg: 0, freqHz: 0 };
  const ch2Trace = ch2P.connected
    ? applyCoupling(ch2Arr, config.ch2.coupling, config.ch2.enabled, totalWindowSec)
    : { samples: Array(sampleSteps).fill(0), vpp: 0, vmax: 0, vmin: 0, vavg: 0, freqHz: 0 };

  return { ch1Trace, ch2Trace };
}

/**
 * Computes true AC RMS voltage (Volts) or current (mA) between `redHole` and `comHole`
 * using the Rust/WASM transient solver over 2 full cycles of the active AC source.
 */
export function evaluateDmmAcWasm(
  mode: 'VOLT' | 'MV' | 'AMP',
  redHole: string,
  comHole: string,
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  fg?: FunctionGeneratorConfig,
  psu?: PowerSupplyConfig,
  fg2?: FunctionGeneratorConfig,
  psu2?: PowerSupplyConfig
): number | null {
  if (!scratch) return null;
  const hasAc =
    Boolean(fg?.outputOn && fg.outHole && fg.gndHole && fg.amplitudeVpp > 0) ||
    Boolean(fg2?.outputOn && fg2.outHole && fg2.gndHole && fg2.amplitudeVpp > 0);
  if (!hasAc) return 0;

  const activeFreq =
    fg?.outputOn && fg.frequencyHz > 0
      ? fg.frequencyHz
      : fg2?.outputOn && fg2.frequencyHz > 0
      ? fg2.frequencyHz
      : 1000;
  // 2 full cycles across 10 divisions => timePerDivSec = (2 / freq) / 10
  const timePerDivSec = Math.max(1e-7, 0.2 / Math.max(1, activeFreq));
  const fallbackFg: FunctionGeneratorConfig = fg ?? {
    outputOn: false,
    waveform: 'SINE',
    frequencyHz: 1000,
    amplitudeVpp: 0,
    dcOffsetV: 0,
    dutyPercent: 50,
    load50Ohm: false,
    sweepOn: false,
    outHole: null,
    gndHole: null,
  };
  const fallbackPsu: PowerSupplyConfig = psu ?? {
    powerOn: false,
    outputOn: false,
    activeChannel: 'CH1',
    trackingMode: 'INDEP',
    ocpEnabled: false,
    ch1Volts: 0,
    ch1CurrentLimit: 1,
    ch2Volts: 0,
    ch2CurrentLimit: 1,
    ch1PosHole: null,
    ch1NegHole: null,
    ch2PosHole: null,
    ch2NegHole: null,
  };

  const shunt = mode === 'AMP' ? { a: redHole, b: comHole, ohms: 0.1 } : undefined;
  const res = solveTransientWasm(
    components,
    wires,
    fallbackFg,
    fallbackPsu,
    {
      running: true,
      timePerDivSec,
      triggerSource: 'CH1',
      triggerLevelV: 0,
      triggerEdge: 'RISING',
      ch1: {
        enabled: true,
        voltsPerDiv: 2,
        offsetDiv: 0,
        coupling: 'AC',
        probeHole: redHole,
        gndHole: comHole,
      },
      ch2: {
        enabled: false,
        voltsPerDiv: 2,
        offsetDiv: 0,
        coupling: 'AC',
        probeHole: null,
        gndHole: null,
      },
    },
    0,
    fg2,
    psu2,
    shunt
  );
  if (!res) return null;

  const samples = res.ch1Trace.samples;
  if (samples.length === 0) return 0;
  let sqSum = 0;
  for (const v of samples) sqSum += v * v;
  const vRms = Math.sqrt(sqSum / samples.length);
  return mode === 'AMP' ? (vRms / 0.1) * 1000 : vRms;
}
