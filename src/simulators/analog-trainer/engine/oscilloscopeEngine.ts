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
  solveLinearSystem,
} from './analogSolver';
import type { AnalogCircuitSolution } from './analogSolver';

export type ScopeCoupling = 'DC' | 'AC' | 'GND';

export interface ScopeChannelConfig {
  enabled: boolean;
  voltsPerDiv: number;
  offsetDiv: number;
  coupling: ScopeCoupling;
  probeHole: string | null;
  gndHole?: string | null;
}

export interface ScopeConfig {
  running: boolean;
  timePerDivSec: number;
  triggerSource: 'CH1' | 'CH2';
  triggerLevelV: number;
  triggerEdge: 'RISING' | 'FALLING';
  ch1: ScopeChannelConfig;
  ch2: ScopeChannelConfig;
}

export interface ScopeChannelTrace {
  samples: number[];
  vpp: number;
  vmax: number;
  vmin: number;
  vavg: number;
  freqHz: number;
}

const EMPTY_TRACE: ScopeChannelTrace = {
  samples: Array(120).fill(0),
  vpp: 0,
  vmax: 0,
  vmin: 0,
  vavg: 0,
  freqHz: 0,
};

function evalWaveform(
  waveform: WaveformType,
  phase: number,
  dutyPercent: number,
  sampleIdx: number
): number {
  const p = ((phase % 1) + 1) % 1;
  if (waveform === 'SINE') return Math.sin(p * Math.PI * 2);
  if (waveform === 'SQUARE') return p < dutyPercent / 100 ? 1 : -1;
  if (waveform === 'TRIANGLE') return p < 0.5 ? -1 + 4 * p : 3 - 4 * p;
  if (waveform === 'SAWTOOTH') return 2 * p - 1;
  if (waveform === 'PULSE') {
    const pw = Math.min(0.45, Math.max(0.06, dutyPercent / 200));
    return p < pw ? 1 : -1;
  }
  return Math.sin(sampleIdx * 12.9898) * 0.6 + Math.cos(sampleIdx * 78.233) * 0.4;
}

function finalizeTrace(
  rawSamples: number[],
  coupling: ScopeCoupling,
  freqHzHint: number
): ScopeChannelTrace {
  const n = rawSamples.length;
  if (n === 0) return EMPTY_TRACE;
  let rawSum = 0;
  for (let i = 0; i < n; i++) rawSum += rawSamples[i];
  const rawMean = rawSum / n;

  const samples: number[] = [];
  let vmin = Infinity;
  let vmax = -Infinity;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const val = coupling === 'AC' ? rawSamples[i] - rawMean : rawSamples[i];
    samples.push(val);
    if (val < vmin) vmin = val;
    if (val > vmax) vmax = val;
    sum += val;
  }

  const vpp = vmax - vmin;
  return {
    samples,
    vpp,
    vmax,
    vmin,
    vavg: sum / n,
    freqHz: vpp > 0.02 ? freqHzHint : 0,
  };
}

/**
 * General Backward-Euler Transient MNA solver supporting all analog components
 * (Resistors, Capacitors, Junction/Signal/Zener Diodes, LEDs, NPN/PNP BJTs,
 * Batteries, Dual DC PSU, and Function Generator AC+DC waveforms).
 */
export function sampleScopePair(
  ch1: ScopeChannelConfig,
  ch2: ScopeChannelConfig,
  gndHole: string | null,
  timePerDivSec: number,
  phaseShiftSec: number,
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  fg: FunctionGeneratorConfig,
  psu?: PowerSupplyConfig,
  precomputedDcSol?: AnalogCircuitSolution,
  extraFgs: FunctionGeneratorConfig[] = [],
  extraPsus: PowerSupplyConfig[] = []
): { ch1Trace: ScopeChannelTrace; ch2Trace: ScopeChannelTrace } {
  const numSamples = 120;
  const totalTimeSec = timePerDivSec * 10;

  const ch1Active = ch1.enabled && isValidAnalogHole(ch1.probeHole) && ch1.coupling !== 'GND';
  const ch2Active = ch2.enabled && isValidAnalogHole(ch2.probeHole) && ch2.coupling !== 'GND';

  if (!ch1Active && !ch2Active) {
    return { ch1Trace: EMPTY_TRACE, ch2Trace: EMPTY_TRACE };
  }

  const activeFgs = [fg, ...extraFgs].filter(
    (f) =>
      f.outputOn &&
      f.amplitudeVpp > 0 &&
      isValidAnalogHole(f.outHole) &&
      isValidAnalogHole(f.gndHole)
  );
  const primaryFg = activeFgs[0] ?? fg;
  const hasFgAc = activeFgs.length > 0;

  // Pure DC fast-path when no AC source is active
  if (!hasFgAc) {
    const dcSol =
      precomputedDcSol ??
      solveAnalogDcCircuit(components, wires, undefined, fg, psu, extraFgs, extraPsus);
    const sampleDc = (ch: ScopeChannelConfig, active: boolean): ScopeChannelTrace => {
      if (!active || !ch.probeHole) return EMPTY_TRACE;
      const gHole = ch.gndHole ?? gndHole;
      const vGndDc = isValidAnalogHole(gHole) ? dcSol.getNodeVoltage(gHole!) : 0;
      const vp = dcSol.getNodeVoltage(ch.probeHole);
      const val = vp !== null && vGndDc !== null ? vp - vGndDc : 0;
      return finalizeTrace(Array(numSamples).fill(val), ch.coupling, 0);
    };
    return {
      ch1Trace: sampleDc(ch1, ch1Active),
      ch2Trace: sampleDc(ch2, ch2Active),
    };
  }

  // Build electrical netlist
  const uf = new UnionFind();
  for (const w of wires) {
    if (!isValidAnalogHole(w.from) || !isValidAnalogHole(w.to)) continue;
    uf.union(normalizeAnalogNode(w.from), normalizeAnalogNode(w.to));
  }

  const validComps = components.filter((c) =>
    c.pins.every((p) => isValidAnalogHole(analogPinToNodeId(p)))
  );

  const batteries = validComps.filter((c) => c.pins.length >= 2 && c.defId in BATTERY_VOLTS);
  const resistors = validComps.filter((c) => c.pins.length >= 2 && c.defId in RESISTANCE_OHMS);
  const capacitors = validComps.filter((c) => c.pins.length >= 2 && c.defId in CAPACITANCE_FARADS);
  const diodes = validComps.filter((c) => c.pins.length >= 2 && c.defId in DIODE_VF);
  const bjts = validComps.filter(
    (c) => c.pins.length === 3 && (c.defId === 'q-2n2222' || c.defId === 'q-2n2907')
  );

  const fgGndNet = uf.find(normalizeAnalogNode(primaryFg.gndHole!));
  const refNet = fgGndNet;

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

  for (const f of activeFgs) {
    getIdx(uf.find(normalizeAnalogNode(f.outHole!)));
    getIdx(uf.find(normalizeAnalogNode(f.gndHole!)));
  }
  for (const comp of validComps) {
    for (const pin of comp.pins) {
      getIdx(uf.find(normalizeAnalogNode(analogPinToNodeId(pin))));
    }
  }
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
  for (const p of activePsuCh1s) {
    getIdx(uf.find(normalizeAnalogNode(p.ch1PosHole!)));
    getIdx(uf.find(normalizeAnalogNode(p.ch1NegHole!)));
  }
  for (const p of activePsuCh2s) {
    getIdx(uf.find(normalizeAnalogNode(p.ch2PosHole!)));
    getIdx(uf.find(normalizeAnalogNode(p.ch2NegHole!)));
  }

  const ch1Net = ch1Active ? uf.find(normalizeAnalogNode(ch1.probeHole!)) : null;
  const ch2Net = ch2Active ? uf.find(normalizeAnalogNode(ch2.probeHole!)) : null;
  const ch1GndHole = ch1.gndHole ?? gndHole;
  const ch2GndHole = ch2.gndHole ?? gndHole;
  const ch1GndNet = isValidAnalogHole(ch1GndHole)
    ? uf.find(normalizeAnalogNode(ch1GndHole!))
    : refNet;
  const ch2GndNet = isValidAnalogHole(ch2GndHole)
    ? uf.find(normalizeAnalogNode(ch2GndHole!))
    : refNet;

  const n = nodeIndex.size;
  if (n === 0) {
    return { ch1Trace: EMPTY_TRACE, ch2Trace: EMPTY_TRACE };
  }

  const ch1Idx = ch1Net ? getIdx(ch1Net) : -2;
  const ch2Idx = ch2Net ? getIdx(ch2Net) : -2;
  const ch1GndIdx = getIdx(ch1GndNet);
  const ch2GndIdx = getIdx(ch2GndNet);

  // Warm up for 2 full FG cycles before the displayed window so capacitors/clampers settle
  const dt = totalTimeSec / (numSamples - 1);
  const periodSec = 1 / Math.max(1, primaryFg.frequencyHz);
  const warmupSec = Math.min(Math.max(2 * periodSec, totalTimeSec), 4 * periodSec);
  const warmupSteps = capacitors.length > 0 ? Math.min(200, Math.max(48, Math.round(warmupSec / dt))) : 0;
  const warmupDt = warmupSteps > 0 ? warmupSec / warmupSteps : dt;

  let prevVoltages = Array(n).fill(0);
  const conducting = new Set<string>();
  const zenerBreakdown = new Set<string>();
  const bjtActive = new Set<string>();
  const bjtSat = new Set<string>();

  const solveStep = (tSec: number, stepIdx: number, stepDt: number) => {
    const stepStartVoltages = prevVoltages;
    for (let iter = 0; iter < 6; iter++) {
      const G: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
      const I: number[] = Array(n).fill(0);

      const addRes = (na: string, nb: string, ohms: number) => {
        if (na === nb) return;
        const g = 1 / ohms;
        const ia = getIdx(na);
        const ib = getIdx(nb);
        if (ia >= 0) G[ia][ia] += g;
        if (ib >= 0) G[ib][ib] += g;
        if (ia >= 0 && ib >= 0) {
          G[ia][ib] -= g;
          G[ib][ia] -= g;
        }
      };

      const addSrc = (np: string, nn: string, v: number, rInt: number) => {
        if (np === nn) return;
        addRes(np, nn, rInt);
        const isrc = v / rInt;
        const ip = getIdx(np);
        const ineg = getIdx(nn);
        if (ip >= 0) I[ip] += isrc;
        if (ineg >= 0) I[ineg] -= isrc;
      };

      for (const f of activeFgs) {
        const fAmp = f.amplitudeVpp / 2;
        const fV = f.dcOffsetV + fAmp * evalWaveform(f.waveform, tSec * f.frequencyHz, f.dutyPercent, stepIdx);
        addSrc(
          uf.find(normalizeAnalogNode(f.outHole!)),
          uf.find(normalizeAnalogNode(f.gndHole!)),
          fV,
          f.load50Ohm ? 50 : 0.5
        );
      }

      for (const bat of batteries) {
        addSrc(
          uf.find(normalizeAnalogNode(analogPinToNodeId(bat.pins[0]))),
          uf.find(normalizeAnalogNode(analogPinToNodeId(bat.pins[1]))),
          BATTERY_VOLTS[bat.defId],
          0.5
        );
      }

      for (const p of activePsuCh1s) {
        addSrc(
          uf.find(normalizeAnalogNode(p.ch1PosHole!)),
          uf.find(normalizeAnalogNode(p.ch1NegHole!)),
          p.ch1Volts,
          0.05
        );
      }
      for (const p of activePsuCh2s) {
        addSrc(
          uf.find(normalizeAnalogNode(p.ch2PosHole!)),
          uf.find(normalizeAnalogNode(p.ch2NegHole!)),
          p.ch2Volts,
          0.05
        );
      }

      for (const r of resistors) {
        addRes(
          uf.find(normalizeAnalogNode(analogPinToNodeId(r.pins[0]))),
          uf.find(normalizeAnalogNode(analogPinToNodeId(r.pins[1]))),
          RESISTANCE_OHMS[r.defId]
        );
      }

      for (const comp of validComps) {
        if (comp.defId !== 'xfmr-adj' || comp.pins.length < 4) continue;
        const pPos = getIdx(uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[0]))));
        const pNeg = getIdx(uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[1]))));
        const sPos = getIdx(uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[2]))));
        const sNeg = getIdx(uf.find(normalizeAnalogNode(analogPinToNodeId(comp.pins[3]))));
        const nRatio =
          Math.max(1, comp.turnsRatio?.n2 ?? 100) /
          Math.max(1, comp.turnsRatio?.n1 ?? 100);
        const gs = 2.0;
        const stampPair = (a: number, b: number, g: number) => {
          if (a === b) return;
          if (a >= 0) G[a][a] += g;
          if (b >= 0) G[b][b] += g;
          if (a >= 0 && b >= 0) {
            G[a][b] -= g;
            G[b][a] -= g;
          }
        };
        const addG = (rIdx: number, cIdx: number, delta: number) => {
          if (rIdx >= 0 && cIdx >= 0) G[rIdx][cIdx] += delta;
        };
        stampPair(pPos, pNeg, 1e-3 + nRatio * nRatio * gs);
        stampPair(sPos, sNeg, gs);
        const gc = nRatio * gs;
        addG(pPos, sPos, -gc);
        addG(pPos, sNeg, gc);
        addG(pNeg, sPos, gc);
        addG(pNeg, sNeg, -gc);
        addG(sPos, pPos, -gc);
        addG(sPos, pNeg, gc);
        addG(sNeg, pPos, gc);
        addG(sNeg, pNeg, -gc);
      }

      // Backward-Euler companion model for every capacitor
      for (const c of capacitors) {
        const na = uf.find(normalizeAnalogNode(analogPinToNodeId(c.pins[0])));
        const nb = uf.find(normalizeAnalogNode(analogPinToNodeId(c.pins[1])));
        if (na === nb) continue;
        const gCap = CAPACITANCE_FARADS[c.defId] / stepDt;
        const ia = getIdx(na);
        const ib = getIdx(nb);
        const vPrev =
          (ia >= 0 ? stepStartVoltages[ia] : 0) -
          (ib >= 0 ? stepStartVoltages[ib] : 0);
        const iEq = gCap * vPrev;
        if (ia >= 0) {
          G[ia][ia] += gCap;
          I[ia] += iEq;
        }
        if (ib >= 0) {
          G[ib][ib] += gCap;
          I[ib] -= iEq;
        }
        if (ia >= 0 && ib >= 0) {
          G[ia][ib] -= gCap;
          G[ib][ia] -= gCap;
        }
      }

      for (const d of diodes) {
        const na = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[0])));
        const nk = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[1])));
        if (conducting.has(d.id)) {
          addSrc(na, nk, DIODE_VF[d.defId], 20);
        } else if (d.defId === 'd-zener' && zenerBreakdown.has(d.id)) {
          addSrc(nk, na, 5.1, 20);
        }
      }

      for (const q of bjts) {
        if (!bjtActive.has(q.id)) continue;
        const ne = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[0])));
        const nb = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[1])));
        const nc = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[2])));
        const isNpn = q.defId === 'q-2n2222';
        if (isNpn) addSrc(nb, ne, 0.68, 25);
        else addSrc(ne, nb, 0.68, 25);

        const ibIdx = getIdx(nb);
        const ieIdx = getIdx(ne);
        const icIdx = getIdx(nc);
        const vb = ibIdx >= 0 ? prevVoltages[ibIdx] : 0;
        const ve = ieIdx >= 0 ? prevVoltages[ieIdx] : 0;
        const ib = Math.max(0, (isNpn ? vb - ve - 0.68 : ve - vb - 0.68) / 25);
        const ic = Math.min(0.5, 100 * ib);
        if (bjtSat.has(q.id)) {
          if (isNpn) addSrc(nc, ne, 0.2, 10);
          else addSrc(ne, nc, 0.2, 10);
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

      for (let i = 0; i < n; i++) G[i][i] += 1e-10;
      const solved = solveLinearSystem(G, I);
      if (!solved) break;
      prevVoltages = solved;

      let changed = false;
      for (const d of diodes) {
        const na = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[0])));
        const nk = uf.find(normalizeAnalogNode(analogPinToNodeId(d.pins[1])));
        const ia = getIdx(na);
        const ik = getIdx(nk);
        const va = ia >= 0 ? prevVoltages[ia] : 0;
        const vk = ik >= 0 ? prevVoltages[ik] : 0;
        const cond = va - vk >= DIODE_VF[d.defId] - 0.01;
        if (cond !== conducting.has(d.id)) {
          if (cond) conducting.add(d.id);
          else conducting.delete(d.id);
          changed = true;
        }
        if (d.defId === 'd-zener') {
          const z = !cond && vk - va >= 5.1 - 0.01;
          if (z !== zenerBreakdown.has(d.id)) {
            if (z) zenerBreakdown.add(d.id);
            else zenerBreakdown.delete(d.id);
            changed = true;
          }
        }
      }
      for (const q of bjts) {
        const ne = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[0])));
        const nb = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[1])));
        const nc = uf.find(normalizeAnalogNode(analogPinToNodeId(q.pins[2])));
        const ie = getIdx(ne);
        const ib = getIdx(nb);
        const ic = getIdx(nc);
        const ve = ie >= 0 ? prevVoltages[ie] : 0;
        const vb = ib >= 0 ? prevVoltages[ib] : 0;
        const vc = ic >= 0 ? prevVoltages[ic] : 0;
        const isNpn = q.defId === 'q-2n2222';
        const vbe = isNpn ? vb - ve : ve - vb;
        const vce = isNpn ? vc - ve : ve - vc;
        const act = vbe >= 0.65;
        const sat = act && vce < 0.2;
        if (act !== bjtActive.has(q.id)) {
          if (act) bjtActive.add(q.id);
          else bjtActive.delete(q.id);
          changed = true;
        }
        if (sat !== bjtSat.has(q.id)) {
          if (sat) bjtSat.add(q.id);
          else bjtSat.delete(q.id);
          changed = true;
        }
      }
      if (!changed) break;
    }
  };

  for (let s = 0; s < warmupSteps; s++) {
    const t = phaseShiftSec - (warmupSteps - s) * warmupDt;
    solveStep(t, s, warmupDt);
  }

  const rawCh1: number[] = [];
  const rawCh2: number[] = [];
  for (let i = 0; i < numSamples; i++) {
    const t = (i / (numSamples - 1)) * totalTimeSec + phaseShiftSec;
    solveStep(t, i, dt);
    if (ch1Active) {
      const vGnd1 = ch1GndIdx >= 0 ? prevVoltages[ch1GndIdx] : 0;
      rawCh1.push((ch1Idx >= 0 ? prevVoltages[ch1Idx] : 0) - vGnd1);
    }
    if (ch2Active) {
      const vGnd2 = ch2GndIdx >= 0 ? prevVoltages[ch2GndIdx] : 0;
      rawCh2.push((ch2Idx >= 0 ? prevVoltages[ch2Idx] : 0) - vGnd2);
    }
  }

  return {
    ch1Trace: ch1Active ? finalizeTrace(rawCh1, ch1.coupling, primaryFg.frequencyHz) : EMPTY_TRACE,
    ch2Trace: ch2Active ? finalizeTrace(rawCh2, ch2.coupling, primaryFg.frequencyHz) : EMPTY_TRACE,
  };
}

export function sampleScopeChannel(
  ch: ScopeChannelConfig,
  gndHole: string | null,
  timePerDivSec: number,
  phaseShiftSec: number,
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  fg: FunctionGeneratorConfig,
  precomputedDcSol?: AnalogCircuitSolution,
  psu?: PowerSupplyConfig
): ScopeChannelTrace {
  return sampleScopePair(
    ch,
    { enabled: false, voltsPerDiv: 2, offsetDiv: 0, coupling: 'DC', probeHole: null },
    gndHole,
    timePerDivSec,
    phaseShiftSec,
    components,
    wires,
    fg,
    psu,
    precomputedDcSol
  ).ch1Trace;
}
