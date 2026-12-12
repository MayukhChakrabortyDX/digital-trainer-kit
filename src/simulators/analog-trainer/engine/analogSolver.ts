import type { JumperWire } from '../../ic-trainer/types/trainer';
import type { FunctionGeneratorConfig } from '../components/FunctionGeneratorInstrument';
import type { PowerSupplyConfig } from '../components/PowerSupplyInstrument';
import type { AnalogPinPos, PlacedAnalogComponent } from '../types/analog';

export type MultimeterMode =
  | 'OFF'
  | 'VOLT'
  | 'MV'
  | 'AMP'
  | 'OHM'
  | 'DIODE'
  | 'CAP'
  | 'HZ';

export type MultimeterSubMode = 'PRIMARY' | 'SECONDARY';

export interface MultimeterReading {
  display: string;
  unit: string;
  subLabel: string;
  numericValue: number | null;
  barPercent: number;
  continuityBeep?: boolean;
}

export const RESISTANCE_OHMS: Record<string, number> = {
  'r-100': 100,
  'r-470': 470,
  'r-1k': 1000,
  'r-4k7': 4700,
  'r-10k': 10000,
};

export const CAPACITANCE_FARADS: Record<string, number> = {
  'c-100n': 100e-9,
  'c-10u': 10e-6,
  'c-100u': 100e-6,
};

export const BATTERY_VOLTS: Record<string, number> = {
  'bat-1v5': 1.5,
  'bat-5v': 5.0,
  'bat-9v': 9.0,
};

export const DIODE_VF: Record<string, number> = {
  'd-1n4007': 0.7,
  'd-1n4148': 0.62,
  'd-zener': 0.72,
  'led-red': 2.0,
  'led-green': 2.2,
  'led-yellow': 2.1,
  'led-blue': 3.0,
};

const VALID_TERM_ROWS = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
const VALID_RAIL_ROWS = new Set(['top+', 'top-', 'bot+', 'bot-']);

/** Validates that a breadboard hole ID (`bb1:row:col`) refers to a physical socket. */
export function isValidAnalogHole(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const parts = raw.split(':');
  if (parts.length !== 3) return false;
  const [boardStr, row, colStr] = parts;
  if (boardStr !== 'bb1' && boardStr !== 'bb2') return false;
  const col = Number(colStr);
  if (!Number.isInteger(col)) return false;
  if (VALID_TERM_ROWS.has(row)) return col >= 1 && col <= 50;
  if (VALID_RAIL_ROWS.has(row)) return col >= 1 && col <= 40;
  return false;
}

export interface AnalogCircuitSolution {
  ledGlows: Record<string, number>;
  getNodeVoltage: (holeId: string) => number | null;
  nodeVoltages?: Record<string, number>;
  refNet?: string;
  psuCh1Amps?: number;
  psuCh2Amps?: number;
  extraPsuAmps?: { ch1: number; ch2: number }[];
  shortWarning?: string | null;
}

export function analogPinToNodeId(pin: AnalogPinPos): string {
  return `bb${pin.board}:${pin.row}:${pin.col}`;
}

/** Map a raw hole ID (`bb1:A:12` or `bb1:top+:3`) to its physical breadboard electrical net. */
export function normalizeAnalogNode(raw: string): string {
  if (!raw.startsWith('bb1:') && !raw.startsWith('bb2:')) return raw;
  const [prefix, row, colStr] = raw.split(':');
  if (row === 'top+' || row === 'top-' || row === 'bot+' || row === 'bot-') {
    return `${prefix}:rail:${row}`;
  }
  if (row === 'A' || row === 'B' || row === 'C' || row === 'D' || row === 'E') {
    return `${prefix}:top:${colStr}`;
  }
  if (row === 'F' || row === 'G' || row === 'H' || row === 'I' || row === 'J') {
    return `${prefix}:bot:${colStr}`;
  }
  return raw;
}

export class UnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    let p = this.parent.get(x);
    if (!p) {
      this.parent.set(x, x);
      return x;
    }
    while (p !== this.parent.get(p)) {
      p = this.parent.get(p)!;
    }
    let curr = x;
    while (curr !== p) {
      const next = this.parent.get(curr)!;
      this.parent.set(curr, p);
      curr = next;
    }
    return p;
  }

  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivot = r;
      }
    }
    if (maxAbs < 1e-14) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }

    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-16) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

function formatOhms(ohms: number): { display: string; unit: string } {
  if (!Number.isFinite(ohms) || ohms > 5e7) {
    return { display: 'OL', unit: 'Ω' };
  }
  if (ohms < 0.05) return { display: '0.00', unit: 'Ω' };
  if (ohms < 1000) return { display: ohms.toFixed(1), unit: 'Ω' };
  if (ohms < 1e6) return { display: (ohms / 1000).toFixed(2), unit: 'kΩ' };
  return { display: (ohms / 1e6).toFixed(2), unit: 'MΩ' };
}

function formatFarads(f: number): { display: string; unit: string } {
  if (!Number.isFinite(f) || f <= 1e-13) {
    return { display: '0.00', unit: 'nF' };
  }
  if (f < 1e-6) return { display: (f * 1e9).toFixed(1), unit: 'nF' };
  if (f < 1e-3) return { display: (f * 1e6).toFixed(2), unit: 'µF' };
  return { display: (f * 1e3).toFixed(2), unit: 'mF' };
}

/**
 * Computes equivalent resistance or capacitance between `redHole` and `comHole`
 * using Nodal Conductance Analysis (MNA) across all breadboard strips, jumper wires,
 * and placed resistors/capacitors.
 */
function solveTwoTerminalImpedance(
  redHole: string,
  comHole: string,
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  mode: 'OHM' | 'CAP'
): number | null {
  const uf = new UnionFind();
  for (const w of wires) {
    uf.union(normalizeAnalogNode(w.from), normalizeAnalogNode(w.to));
  }

  const netRed = uf.find(normalizeAnalogNode(redHole));
  const netCom = uf.find(normalizeAnalogNode(comHole));

  if (netRed === netCom) {
    return mode === 'OHM' ? 0 : Infinity;
  }

  const edges: { a: string; b: string; weight: number }[] = [];
  for (const comp of components) {
    if (comp.pins.length < 2) continue;
    const n0 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[0])));
    const n1 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[1])));
    if (n0 === n1) continue;

    if (mode === 'OHM' && comp.defId in RESISTANCE_OHMS) {
      edges.push({ a: n0, b: n1, weight: 1 / RESISTANCE_OHMS[comp.defId] });
    } else if (mode === 'OHM' && comp.defId === 'xfmr-adj' && comp.pins.length >= 4) {
      // Primary & secondary isolated 2-ohm copper windings
      edges.push({ a: n0, b: n1, weight: 0.5 });
      const s0 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[2])));
      const s1 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[3])));
      if (s0 !== s1) edges.push({ a: s0, b: s1, weight: 0.5 });
    } else if (mode === 'CAP' && comp.defId in CAPACITANCE_FARADS) {
      edges.push({ a: n0, b: n1, weight: CAPACITANCE_FARADS[comp.defId] });
    }
  }

  if (edges.length === 0) return null;

  // Keep only nodes reachable from edges, plus netRed and netCom
  const nodeIndex = new Map<string, number>();
  const getIdx = (net: string): number => {
    if (net === netCom) return -1; // Reference ground (0V)
    let idx = nodeIndex.get(net);
    if (idx === undefined) {
      idx = nodeIndex.size;
      nodeIndex.set(net, idx);
    }
    return idx;
  };

  getIdx(netRed);
  for (const e of edges) {
    getIdx(e.a);
    getIdx(e.b);
  }

  const n = nodeIndex.size;
  if (n === 0) return null;

  const G: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const I: number[] = Array(n).fill(0);

  for (const e of edges) {
    const ia = getIdx(e.a);
    const ib = getIdx(e.b);
    if (ia >= 0) G[ia][ia] += e.weight;
    if (ib >= 0) G[ib][ib] += e.weight;
    if (ia >= 0 && ib >= 0) {
      G[ia][ib] -= e.weight;
      G[ib][ia] -= e.weight;
    }
  }

  // Tiny leakage to ground on floating islands so matrix stays non-singular
  for (let i = 0; i < n; i++) {
    G[i][i] += 1e-12;
  }

  const redIdx = getIdx(netRed);
  I[redIdx] = 1; // Inject 1A (or 1C) at netRed

  const V = solveLinearSystem(G, I);
  if (!V) return null;
  const vRed = V[redIdx];
  if (!Number.isFinite(vRed) || vRed <= 0) return null;

  if (mode === 'OHM') {
    // R_eq = V_red / 1A
    return vRed > 1e8 ? null : vRed;
  }
  // C_eq = 1C / V_red
  const cEq = 1 / vRed;
  return cEq < 1e-13 ? null : cEq;
}

export interface MultimeterSolverOptions {
  preSolvedDc?: AnalogCircuitSolution;
  solveDcWithShunt?: (shunt: { a: string; b: string; ohms: number }) => AnalogCircuitSolution | null;
  sampleAcRms?: (mode: 'VOLT' | 'MV' | 'AMP') => number | null;
}

export function evaluateMultimeter(
  mode: MultimeterMode,
  redHole: string | null,
  comHole: string | null,
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  subMode: MultimeterSubMode = 'PRIMARY',
  fg?: FunctionGeneratorConfig,
  psu?: PowerSupplyConfig,
  extraFgs: FunctionGeneratorConfig[] = [],
  extraPsus: PowerSupplyConfig[] = [],
  solverOptions?: MultimeterSolverOptions
): MultimeterReading {
  if (mode === 'OFF') {
    return {
      display: '',
      unit: '',
      subLabel: 'POWER OFF',
      numericValue: null,
      barPercent: 0,
    };
  }

  if (!redHole || !comHole) {
    if (mode === 'OHM') {
      return {
        display: 'OL',
        unit: 'Ω',
        subLabel: subMode === 'SECONDARY' ? 'CONTINUITY' : 'RESISTANCE',
        numericValue: null,
        barPercent: 0,
      };
    }
    if (mode === 'DIODE') {
      return {
        display: 'OL',
        unit: 'V',
        subLabel: 'DIODE / BJT',
        numericValue: null,
        barPercent: 0,
      };
    }
    if (mode === 'CAP') {
      return {
        display: '0.00',
        unit: 'nF',
        subLabel: 'CAPACITANCE',
        numericValue: 0,
        barPercent: 0,
      };
    }
    if (mode === 'MV') {
      return {
        display: '0.00',
        unit: 'mV',
        subLabel: subMode === 'SECONDARY' ? 'AC mV (RMS)' : 'DC mV',
        numericValue: 0,
        barPercent: 0,
      };
    }
    if (mode === 'AMP') {
      return {
        display: '0.00',
        unit: 'mA',
        subLabel: subMode === 'SECONDARY' ? 'AC CURRENT' : 'DC CURRENT',
        numericValue: 0,
        barPercent: 0,
      };
    }
    if (mode === 'HZ') {
      return {
        display: '0.00',
        unit: subMode === 'SECONDARY' ? '%' : 'Hz',
        subLabel: subMode === 'SECONDARY' ? 'DUTY CYCLE' : 'FREQUENCY',
        numericValue: 0,
        barPercent: 0,
      };
    }
    return {
      display: '0.000',
      unit: 'V',
      subLabel: subMode === 'SECONDARY' ? 'AC VOLTAGE' : 'DC VOLTAGE',
      numericValue: 0,
      barPercent: 0,
    };
  }

  const uf = new UnionFind();
  for (const w of wires) {
    uf.union(normalizeAnalogNode(w.from), normalizeAnalogNode(w.to));
  }
  const netRed = uf.find(normalizeAnalogNode(redHole));
  const netCom = uf.find(normalizeAnalogNode(comHole));

  if (mode === 'OHM') {
    const r = solveTwoTerminalImpedance(redHole, comHole, components, wires, 'OHM');
    const isCont = subMode === 'SECONDARY';
    if (r === null) {
      return {
        display: 'OL',
        unit: 'Ω',
        subLabel: isCont ? 'CONT • OPEN' : 'OPEN CIRCUIT',
        numericValue: null,
        barPercent: 0,
      };
    }
    const fmt = formatOhms(r);
    const bar = r < 0.05 ? 100 : Math.min(100, Math.max(4, (Math.log10(r + 1) / 7) * 100));
    return {
      display: fmt.display,
      unit: fmt.unit,
      subLabel: isCont ? (r < 50 ? 'CONT • SHORT' : 'CONT • HIGH Ω') : 'RESISTANCE',
      numericValue: r,
      barPercent: bar,
      continuityBeep: r < 50,
    };
  }

  if (mode === 'CAP') {
    if (netRed === netCom) {
      return {
        display: '0.00',
        unit: 'nF',
        subLabel: 'SHORTED PROBES',
        numericValue: 0,
        barPercent: 0,
      };
    }
    const c = solveTwoTerminalImpedance(redHole, comHole, components, wires, 'CAP');
    if (c === null) {
      return {
        display: '0.00',
        unit: 'nF',
        subLabel: 'NO CAPACITOR',
        numericValue: 0,
        barPercent: 0,
      };
    }
    const fmt = formatFarads(c);
    const bar = Math.min(100, Math.max(6, ((Math.log10(c * 1e9) + 1) / 7) * 100));
    return {
      display: fmt.display,
      unit: fmt.unit,
      subLabel: 'CAPACITANCE',
      numericValue: c,
      barPercent: bar,
    };
  }

  if (mode === 'DIODE') {
    if (netRed === netCom) {
      return {
        display: '0.000',
        unit: 'V',
        subLabel: 'CONTINUITY',
        numericValue: 0,
        barPercent: 100,
        continuityBeep: true,
      };
    }
    for (const comp of components) {
      if (comp.pins.length < 2) continue;
      const n0 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[0])));
      const n1 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[1])));
      if (comp.defId in DIODE_VF) {
        if (n0 === netRed && n1 === netCom) {
          const vf = DIODE_VF[comp.defId];
          const lbl = comp.defId.startsWith('led-')
            ? 'LED FWD'
            : comp.defId === 'd-zener'
              ? 'ZENER FWD'
              : 'SILICON FWD';
          return {
            display: vf.toFixed(3),
            unit: 'V',
            subLabel: lbl,
            numericValue: vf,
            barPercent: Math.min(100, (vf / 3.3) * 100),
          };
        }
        if (n0 === netCom && n1 === netRed) {
          return {
            display: 'OL',
            unit: 'V',
            subLabel: 'REV BIAS',
            numericValue: null,
            barPercent: 0,
          };
        }
      }
      if (comp.defId.startsWith('q-') && comp.pins.length === 3) {
        const nB = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[1])));
        const nC = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[2])));
        const isNpn = comp.defId === 'q-2n2222';
        if (isNpn && nB === netRed && (n0 === netCom || nC === netCom)) {
          return {
            display: '0.680',
            unit: 'V',
            subLabel: n0 === netCom ? 'NPN B-E' : 'NPN B-C',
            numericValue: 0.68,
            barPercent: 22,
          };
        }
        if (!isNpn && nB === netCom && (n0 === netRed || nC === netRed)) {
          return {
            display: '0.680',
            unit: 'V',
            subLabel: n0 === netRed ? 'PNP B-E' : 'PNP B-C',
            numericValue: 0.68,
            barPercent: 22,
          };
        }
      }
    }
    return {
      display: 'OL',
      unit: 'V',
      subLabel: 'OPEN / OL',
      numericValue: null,
      barPercent: 0,
    };
  }

  if (mode === 'HZ') {
    const isDuty = subMode === 'SECONDARY';
    const allFgs = [fg, ...extraFgs].filter(
      (f): f is FunctionGeneratorConfig =>
        Boolean(f?.outputOn && f.outHole && f.gndHole)
    );
    const activeFg =
      allFgs.find(
        (f) =>
          netRed !== netCom &&
          ((uf.find(normalizeAnalogNode(f.outHole!)) === netRed &&
            uf.find(normalizeAnalogNode(f.gndHole!)) === netCom) ||
            (uf.find(normalizeAnalogNode(f.outHole!)) === netCom &&
              uf.find(normalizeAnalogNode(f.gndHole!)) === netRed))
      ) ?? allFgs[0];
    const hasFgSignal =
      Boolean(activeFg) &&
      netRed !== netCom &&
      ((uf.find(normalizeAnalogNode(activeFg.outHole!)) === netRed &&
        uf.find(normalizeAnalogNode(activeFg.gndHole!)) === netCom) ||
        (uf.find(normalizeAnalogNode(activeFg.outHole!)) === netCom &&
          uf.find(normalizeAnalogNode(activeFg.gndHole!)) === netRed));

    if (hasFgSignal && activeFg) {
      if (isDuty) {
        const d =
          activeFg.waveform === 'SQUARE' || activeFg.waveform === 'PULSE'
            ? activeFg.dutyPercent
            : 50;
        return {
          display: d.toFixed(1),
          unit: '%',
          subLabel: 'DUTY CYCLE',
          numericValue: d,
          barPercent: d,
        };
      }
      const hz = activeFg.frequencyHz;
      if (hz >= 1e6) {
        return {
          display: (hz / 1e6).toFixed(3),
          unit: 'MHz',
          subLabel: `FG ${activeFg.waveform}`,
          numericValue: hz,
          barPercent: 95,
        };
      }
      if (hz >= 1e3) {
        return {
          display: (hz / 1e3).toFixed(2),
          unit: 'kHz',
          subLabel: `FG ${activeFg.waveform}`,
          numericValue: hz,
          barPercent: Math.min(90, 40 + Math.log10(hz) * 8),
        };
      }
      return {
        display: hz.toFixed(1),
        unit: 'Hz',
        subLabel: `FG ${activeFg.waveform}`,
        numericValue: hz,
        barPercent: Math.min(50, (hz / 1000) * 50),
      };
    }

    return {
      display: isDuty ? '0.0' : '0.00',
      unit: isDuty ? '%' : 'Hz',
      subLabel: isDuty ? 'DUTY CYCLE' : 'FREQUENCY (DC)',
      numericValue: 0,
      barPercent: 0,
    };
  }

  if (mode === 'AMP') {
    const isAc = subMode === 'SECONDARY';
    if (netRed === netCom) {
      return {
        display: '0.00',
        unit: 'mA',
        subLabel: isAc ? 'AC CURRENT' : 'DC CURRENT',
        numericValue: 0,
        barPercent: 0,
      };
    }
    const shunt = {
      a: redHole,
      b: comHole,
      ohms: 0.1,
    };
    const sol =
      (!isAc ? solverOptions?.solveDcWithShunt?.(shunt) : null) ??
      solveAnalogDcCircuit(
        components,
        wires,
        shunt,
        fg,
        psu,
        extraFgs,
        extraPsus
      );
    const va = sol.getNodeVoltage(redHole);
    const vb = sol.getNodeVoltage(comHole);
    if (!isAc && (va === null || vb === null)) {
      return {
        display: '0.00',
        unit: 'mA',
        subLabel: 'DC CURRENT',
        numericValue: 0,
        barPercent: 0,
      };
    }
    const rawMa = va !== null && vb !== null ? ((va - vb) / 0.1) * 1000 : 0;
    const acMa = isAc ? (solverOptions?.sampleAcRms?.('AMP') ?? 0) : 0;
    const ma = isAc ? acMa : rawMa;
    const absMa = Math.abs(ma);
    const bar = Math.min(100, (absMa / 100) * 100);
    if (absMa >= 1000) {
      return {
        display: (ma / 1000).toFixed(2),
        unit: 'A',
        subLabel: isAc ? 'AC CURRENT' : 'DC CURRENT',
        numericValue: ma,
        barPercent: 100,
      };
    }
    return {
      display: ma.toFixed(2),
      unit: 'mA',
      subLabel: isAc ? 'AC CURRENT' : 'DC CURRENT',
      numericValue: ma,
      barPercent: bar,
    };
  }

  // VOLT or MV
  const isMv = mode === 'MV';
  const isAc = subMode === 'SECONDARY';
  if (netRed === netCom) {
    return {
      display: isMv ? '0.00' : '0.000',
      unit: isMv ? 'mV' : 'V',
      subLabel: isAc ? (isMv ? 'AC mV' : 'AC VOLTAGE') : isMv ? 'DC mV' : 'DC VOLTAGE',
      numericValue: 0,
      barPercent: 0,
    };
  }

  let dv = 0;
  if (isAc) {
    const wasmAc = solverOptions?.sampleAcRms?.(isMv ? 'MV' : 'VOLT');
    if (wasmAc !== null && wasmAc !== undefined) {
      dv = wasmAc;
    } else if (fg?.outputOn && fg.outHole && fg.gndHole) {
      // Fallback analytic AC RMS when WASM transient sampler is unavailable
      const nOut = uf.find(normalizeAnalogNode(fg.outHole));
      const nGnd = uf.find(normalizeAnalogNode(fg.gndHole));
      let acGain = 0;
      if (
        (nOut === netRed && nGnd === netCom) ||
        (nOut === netCom && nGnd === netRed)
      ) {
        acGain = 1;
      } else if (
        (netCom === nGnd && netRed !== nGnd) ||
        (netRed === nGnd && netCom !== nGnd)
      ) {
        const probeNet = netCom === nGnd ? netRed : netCom;
        let rSeries = 0;
        let rShunt = 0;
        let cShunt = 0;
        for (const comp of components) {
          if (comp.pins.length < 2) continue;
          const p0 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[0])));
          const p1 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[1])));
          if (comp.defId in RESISTANCE_OHMS) {
            const r = RESISTANCE_OHMS[comp.defId];
            if ((p0 === nOut && p1 === probeNet) || (p1 === nOut && p0 === probeNet)) {
              rSeries = rSeries === 0 ? r : (rSeries * r) / (rSeries + r);
            } else if ((p0 === probeNet && p1 === nGnd) || (p1 === probeNet && p0 === nGnd)) {
              rShunt = rShunt === 0 ? r : (rShunt * r) / (rShunt + r);
            }
          } else if (comp.defId in CAPACITANCE_FARADS) {
            const c = CAPACITANCE_FARADS[comp.defId];
            if ((p0 === probeNet && p1 === nGnd) || (p1 === probeNet && p0 === nGnd)) {
              cShunt += c;
            }
          }
        }
        if (rSeries > 0 && rShunt > 0) {
          acGain = rShunt / (rSeries + rShunt);
        } else if (rSeries > 0 && cShunt > 0) {
          const omega = 2 * Math.PI * fg.frequencyHz;
          const rc = rSeries * cShunt;
          acGain = 1 / Math.sqrt(1 + (omega * rc) ** 2);
        }
      }

      if (acGain > 0) {
        const vPeak = (fg.amplitudeVpp / 2) * acGain;
        if (fg.waveform === 'SQUARE') {
          dv = vPeak;
        } else if (fg.waveform === 'TRIANGLE' || fg.waveform === 'SAWTOOTH') {
          dv = vPeak / Math.sqrt(3);
        } else if (fg.waveform === 'PULSE') {
          dv = fg.amplitudeVpp * acGain * Math.sqrt(fg.dutyPercent / 100);
        } else {
          dv = vPeak / Math.SQRT2;
        }
      }
    }
  } else {
    const sol =
      solverOptions?.preSolvedDc ??
      solveAnalogDcCircuit(components, wires, undefined, fg, psu, extraFgs, extraPsus);
    const va = sol.getNodeVoltage(redHole);
    const vb = sol.getNodeVoltage(comHole);
    if (va !== null && vb !== null) {
      dv = va - vb;
    }
  }

  if (isMv) {
    const mv = dv * 1000;
    return {
      display: Math.abs(mv) > 999.9 ? 'OL' : mv.toFixed(2),
      unit: 'mV',
      subLabel: isAc ? 'AC mV (RMS)' : 'DC mV',
      numericValue: Math.abs(mv) > 999.9 ? null : mv,
      barPercent: Math.min(100, (Math.abs(mv) / 1000) * 100),
    };
  }
  return {
    display: Math.abs(dv) < 0.0005 ? '0.000' : dv.toFixed(3),
    unit: 'V',
    subLabel: isAc ? 'AC V (RMS)' : 'DC VOLTAGE',
    numericValue: dv,
    barPercent: Math.min(100, (Math.abs(dv) / 12) * 100),
  };
}

export function solveAnalogDcCircuit(
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  extraShunt?: { a: string; b: string; ohms: number },
  fg?: FunctionGeneratorConfig,
  psu?: PowerSupplyConfig,
  extraFgs: FunctionGeneratorConfig[] = [],
  extraPsus: PowerSupplyConfig[] = []
): AnalogCircuitSolution {
  const uf = new UnionFind();
  for (const w of wires) {
    if (!isValidAnalogHole(w.from) || !isValidAnalogHole(w.to)) continue;
    uf.union(normalizeAnalogNode(w.from), normalizeAnalogNode(w.to));
  }

  const validComponents = components.filter((c) =>
    c.pins.every((p) => isValidAnalogHole(analogPinToNodeId(p)))
  );

  const batteries = validComponents.filter(
    (c) => c.pins.length >= 2 && c.defId in BATTERY_VOLTS
  );
  const activeFgs = [fg, ...extraFgs].filter(
    (f): f is FunctionGeneratorConfig =>
      Boolean(f?.outputOn && isValidAnalogHole(f.outHole) && isValidAnalogHole(f.gndHole))
  );
  const allPsus = [psu, ...extraPsus];
  const activePsuCh1s = allPsus.filter(
    (p): p is PowerSupplyConfig =>
      Boolean(
        p?.powerOn &&
          p.outputOn &&
          isValidAnalogHole(p.ch1PosHole) &&
          isValidAnalogHole(p.ch1NegHole)
      )
  );
  const activePsuCh2s = allPsus.filter(
    (p): p is PowerSupplyConfig =>
      Boolean(
        p?.powerOn &&
          p.outputOn &&
          isValidAnalogHole(p.ch2PosHole) &&
          isValidAnalogHole(p.ch2NegHole)
      )
  );
  if (
    batteries.length === 0 &&
    activeFgs.length === 0 &&
    activePsuCh1s.length === 0 &&
    activePsuCh2s.length === 0
  ) {
    return {
      ledGlows: {},
      getNodeVoltage: () => null,
      nodeVoltages: {},
      psuCh1Amps: 0,
      psuCh2Amps: 0,
      extraPsuAmps: extraPsus.map(() => ({ ch1: 0, ch2: 0 })),
      shortWarning: null,
    };
  }

  // Use first battery's negative terminal, PSU negative, or FG GND as global 0V reference
  const refNet =
    batteries.length > 0
      ? uf.find(normalizeAnalogNode(analogPinToNodeId(batteries[0].pins[1])))
      : activePsuCh1s.length > 0
        ? uf.find(normalizeAnalogNode(activePsuCh1s[0].ch1NegHole!))
        : activePsuCh2s.length > 0
          ? uf.find(normalizeAnalogNode(activePsuCh2s[0].ch2NegHole!))
          : uf.find(normalizeAnalogNode(activeFgs[0].gndHole!));

  const nodeIndex = new Map<string, number>();
  const getIdx = (net: string): number => {
    if (net === refNet) return -1;
    let idx = nodeIndex.get(net);
    if (idx === undefined) {
      idx = nodeIndex.size;
      nodeIndex.set(net, idx);
    }
    return idx;
  };

  for (const comp of validComponents) {
    for (const pin of comp.pins) {
      getIdx(uf.find(normalizeAnalogNode(analogPinToNodeId(pin))));
    }
  }
  for (const f of activeFgs) {
    getIdx(uf.find(normalizeAnalogNode(f.outHole!)));
    getIdx(uf.find(normalizeAnalogNode(f.gndHole!)));
  }
  for (const p of activePsuCh1s) {
    getIdx(uf.find(normalizeAnalogNode(p.ch1PosHole!)));
    getIdx(uf.find(normalizeAnalogNode(p.ch1NegHole!)));
  }
  for (const p of activePsuCh2s) {
    getIdx(uf.find(normalizeAnalogNode(p.ch2PosHole!)));
    getIdx(uf.find(normalizeAnalogNode(p.ch2NegHole!)));
  }
  if (extraShunt) {
    getIdx(uf.find(normalizeAnalogNode(extraShunt.a)));
    getIdx(uf.find(normalizeAnalogNode(extraShunt.b)));
  }

  const n = nodeIndex.size;
  if (n === 0) {
    return { ledGlows: {}, getNodeVoltage: () => 0 };
  }

  const diodeComps = validComponents.filter(
    (c) => c.pins.length >= 2 && c.defId in DIODE_VF
  );
  const bjtComps = validComponents.filter(
    (c) => c.pins.length === 3 && (c.defId === 'q-2n2222' || c.defId === 'q-2n2907')
  );
  const conducting = new Set<string>();
  const zenerBreakdown = new Set<string>();
  const bjtActive = new Set<string>();
  const bjtSat = new Set<string>();
  let lastVoltages: number[] = Array(n).fill(0);

  for (let iter = 0; iter < 12; iter++) {
    const G: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const I: number[] = Array(n).fill(0);

    const addResistor = (netA: string, netB: string, ohms: number) => {
      if (netA === netB) return;
      const g = 1 / ohms;
      const ia = getIdx(netA);
      const ib = getIdx(netB);
      if (ia >= 0) G[ia][ia] += g;
      if (ib >= 0) G[ib][ib] += g;
      if (ia >= 0 && ib >= 0) {
        G[ia][ib] -= g;
        G[ib][ia] -= g;
      }
    };

    const addNortonSource = (
      netPos: string,
      netNeg: string,
      volts: number,
      rInt: number
    ) => {
      if (netPos === netNeg) return;
      addResistor(netPos, netNeg, rInt);
      const iSrc = volts / rInt;
      const ip = getIdx(netPos);
      const ineg = getIdx(netNeg);
      if (ip >= 0) I[ip] += iSrc;
      if (ineg >= 0) I[ineg] -= iSrc;
    };

    for (const bat of batteries) {
      const netPos = uf.find(normalizeAnalogNode(analogPinToNodeId(bat.pins[0])));
      const netNeg = uf.find(normalizeAnalogNode(analogPinToNodeId(bat.pins[1])));
      addNortonSource(netPos, netNeg, BATTERY_VOLTS[bat.defId], 0.5);
    }

    for (const f of activeFgs) {
      const netOut = uf.find(normalizeAnalogNode(f.outHole!));
      const netGnd = uf.find(normalizeAnalogNode(f.gndHole!));
      const rInt = f.load50Ohm ? 50 : 0.5;
      addNortonSource(netOut, netGnd, f.dcOffsetV, rInt);
    }

    for (const p of activePsuCh1s) {
      const netPos = uf.find(normalizeAnalogNode(p.ch1PosHole!));
      const netNeg = uf.find(normalizeAnalogNode(p.ch1NegHole!));
      addNortonSource(netPos, netNeg, p.ch1Volts, 0.05);
    }

    for (const p of activePsuCh2s) {
      const netPos = uf.find(normalizeAnalogNode(p.ch2PosHole!));
      const netNeg = uf.find(normalizeAnalogNode(p.ch2NegHole!));
      addNortonSource(netPos, netNeg, p.ch2Volts, 0.05);
    }

    for (const comp of validComponents) {
      if (comp.defId === 'xfmr-adj' && comp.pins.length >= 4) {
        const p0 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[0])));
        const p1 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[1])));
        const s0 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[2])));
        const s1 = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[3])));
        addResistor(p0, p1, 2);
        addResistor(s0, s1, 2);
        continue;
      }
      if (comp.pins.length < 2 || !(comp.defId in RESISTANCE_OHMS)) continue;
      const na = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[0])));
      const nb = uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[1])));
      addResistor(na, nb, RESISTANCE_OHMS[comp.defId]);
    }

    if (extraShunt) {
      addResistor(
        uf.find(normalizeAnalogNode(extraShunt.a)),
        uf.find(normalizeAnalogNode(extraShunt.b)),
        extraShunt.ohms
      );
    }

    for (const q of bjtComps) {
      if (!bjtActive.has(q.id)) continue;
      const ne = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[0])));
      const nb = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[1])));
      const nc = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[2])));
      const isNpn = q.defId === 'q-2n2222';
      if (isNpn) {
        addNortonSource(nb, ne, 0.68, 25);
      } else {
        addNortonSource(ne, nb, 0.68, 25);
      }
      const ibIdx = getIdx(nb);
      const ieIdx = getIdx(ne);
      const icIdx = getIdx(nc);
      const vb = ibIdx >= 0 ? lastVoltages[ibIdx] : 0;
      const ve = ieIdx >= 0 ? lastVoltages[ieIdx] : 0;
      const ib = Math.max(0, (isNpn ? vb - ve - 0.68 : ve - vb - 0.68) / 25);
      const ic = Math.min(0.5, 100 * ib);
      if (bjtSat.has(q.id)) {
        if (isNpn) addNortonSource(nc, ne, 0.2, 10);
        else addNortonSource(ne, nc, 0.2, 10);
      } else if (ic > 1e-6) {
        if (isNpn) {
          if (icIdx >= 0) I[icIdx] -= ic;
          if (ieIdx >= 0) I[ieIdx] += ic;
        } else {
          if (ieIdx >= 0) I[ieIdx] -= ic;
          if (icIdx >= 0) I[icIdx] += ic;
        }
      }
    }

    for (const d of diodeComps) {
      const na = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[0])));
      const nk = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[1])));
      if (conducting.has(d.id)) {
        const vf = DIODE_VF[d.defId];
        // Forward-biased diode/LED: anode is +Vf above cathode + 20 ohm series resistance
        addNortonSource(na, nk, vf, 20);
      } else if (d.defId === 'd-zener' && zenerBreakdown.has(d.id)) {
        // Reverse-biased 5.1V Zener breakdown: cathode is +5.1V above anode + 20 ohm
        addNortonSource(nk, na, 5.1, 20);
      }
    }

    for (let i = 0; i < n; i++) {
      G[i][i] += 1e-11;
    }

    const solved = solveLinearSystem(G, I);
    if (!solved) break;
    lastVoltages = solved;

    let changed = false;
    for (const d of diodeComps) {
      const na = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[0])));
      const nk = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[1])));
      const ia = getIdx(na);
      const ik = getIdx(nk);
      const va = ia >= 0 ? lastVoltages[ia] : 0;
      const vk = ik >= 0 ? lastVoltages[ik] : 0;
      const shouldConduct = va - vk >= DIODE_VF[d.defId] - 0.01;
      if (shouldConduct !== conducting.has(d.id)) {
        if (shouldConduct) conducting.add(d.id);
        else conducting.delete(d.id);
        changed = true;
      }
      if (d.defId === 'd-zener') {
        const shouldZener = !shouldConduct && vk - va >= 5.1 - 0.01;
        if (shouldZener !== zenerBreakdown.has(d.id)) {
          if (shouldZener) zenerBreakdown.add(d.id);
          else zenerBreakdown.delete(d.id);
          changed = true;
        }
      }
    }
    for (const q of bjtComps) {
      const ne = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[0])));
      const nb = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[1])));
      const nc = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[2])));
      const ie = getIdx(ne);
      const ib = getIdx(nb);
      const ic = getIdx(nc);
      const ve = ie >= 0 ? lastVoltages[ie] : 0;
      const vb = ib >= 0 ? lastVoltages[ib] : 0;
      const vc = ic >= 0 ? lastVoltages[ic] : 0;
      const isNpn = q.defId === 'q-2n2222';
      const vbe = isNpn ? vb - ve : ve - vb;
      const vce = isNpn ? vc - ve : ve - vc;
      const shouldActive = vbe >= 0.65;
      const shouldSat = shouldActive && vce < 0.2;
      if (shouldActive !== bjtActive.has(q.id)) {
        if (shouldActive) bjtActive.add(q.id);
        else bjtActive.delete(q.id);
        changed = true;
      }
      if (shouldSat !== bjtSat.has(q.id)) {
        if (shouldSat) bjtSat.add(q.id);
        else bjtSat.delete(q.id);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const ledGlows: Record<string, number> = {};
  for (const d of diodeComps) {
    if (!d.defId.startsWith('led-') || !conducting.has(d.id)) continue;
    const na = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[0])));
    const nk = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[1])));
    const ia = getIdx(na);
    const ik = getIdx(nk);
    const va = ia >= 0 ? lastVoltages[ia] : 0;
    const vk = ik >= 0 ? lastVoltages[ik] : 0;
    const currentMa = ((va - vk - DIODE_VF[d.defId]) / 20) * 1000;
    if (currentMa > 0.3) {
      ledGlows[d.id] = Math.min(1, Math.max(0.25, currentMa / 15));
    }
  }

  const getNodeVoltage = (holeId: string): number | null => {
    const net = uf.find(normalizeAnalogNode(holeId));
    if (net === refNet) return 0;
    const idx = nodeIndex.get(net);
    if (idx === undefined) return null;
    return lastVoltages[idx] ?? null;
  };

  const calcPsuAmps = (p?: PowerSupplyConfig): { ch1: number; ch2: number } => {
    let ch1 = 0;
    let ch2 = 0;
    if (
      p?.powerOn &&
      p.outputOn &&
      isValidAnalogHole(p.ch1PosHole) &&
      isValidAnalogHole(p.ch1NegHole)
    ) {
      const vp = getNodeVoltage(p.ch1PosHole!);
      const vn = getNodeVoltage(p.ch1NegHole!);
      if (vp !== null && vn !== null) {
        ch1 = Math.max(0, Math.abs(p.ch1Volts - (vp - vn)) / 0.05);
      }
    }
    if (
      p?.powerOn &&
      p.outputOn &&
      isValidAnalogHole(p.ch2PosHole) &&
      isValidAnalogHole(p.ch2NegHole)
    ) {
      const vp = getNodeVoltage(p.ch2PosHole!);
      const vn = getNodeVoltage(p.ch2NegHole!);
      if (vp !== null && vn !== null) {
        ch2 = Math.max(0, Math.abs(p.ch2Volts - (vp - vn)) / 0.05);
      }
    }
    return { ch1, ch2 };
  };

  const primaryAmps = calcPsuAmps(psu);
  const extraPsuAmps = extraPsus.map(calcPsuAmps);

  const nodeVoltages: Record<string, number> = { [refNet]: 0 };
  for (const [net, idx] of nodeIndex.entries()) {
    nodeVoltages[net] = lastVoltages[idx] ?? 0;
  }

  let shortWarning: string | null = null;
  for (const bat of batteries) {
    const np = uf.find(normalizeAnalogNode(analogPinToNodeId(bat.pins[0])));
    const nn = uf.find(normalizeAnalogNode(analogPinToNodeId(bat.pins[1])));
    if (np === nn) {
      shortWarning = 'Short circuit across battery terminals!';
    }
  }
  for (const p of activePsuCh1s) {
    if (
      uf.find(normalizeAnalogNode(p.ch1PosHole!)) ===
      uf.find(normalizeAnalogNode(p.ch1NegHole!))
    ) {
      shortWarning = 'Short circuit across PSU CH1 terminals!';
    }
  }

  return {
    ledGlows,
    getNodeVoltage,
    nodeVoltages,
    refNet,
    psuCh1Amps: primaryAmps.ch1,
    psuCh2Amps: primaryAmps.ch2,
    extraPsuAmps,
    shortWarning,
  };
}
