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
}

export interface ScopeConfig {
  running: boolean;
  timePerDivSec: number;
  triggerSource: 'CH1' | 'CH2';
  triggerLevelV: number;
  triggerEdge: 'RISING' | 'FALLING';
  gndHole: string | null;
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
  precomputedDcSol?: AnalogCircuitSolution
): { ch1Trace: ScopeChannelTrace; ch2Trace: ScopeChannelTrace } {
  const numSamples = 120;
  const totalTimeSec = timePerDivSec * 10;

  const ch1Active = ch1.enabled && isValidAnalogHole(ch1.probeHole) && ch1.coupling !== 'GND';
  const ch2Active = ch2.enabled && isValidAnalogHole(ch2.probeHole) && ch2.coupling !== 'GND';

  if (!ch1Active && !ch2Active) {
    return { ch1Trace: EMPTY_TRACE, ch2Trace: EMPTY_TRACE };
  }

  const hasFgAc = Boolean(
    fg.outputOn &&
      fg.amplitudeVpp > 0 &&
      isValidAnalogHole(fg.outHole) &&
      isValidAnalogHole(fg.gndHole)
  );

  // Pure DC fast-path when no AC source is active
  if (!hasFgAc) {
    const dcSol = precomputedDcSol ?? solveAnalogDcCircuit(components, wires, undefined, fg, psu);
    const vGndDc = isValidAnalogHole(gndHole) ? dcSol.getNodeVoltage(gndHole!) : 0;
    const sampleDc = (ch: ScopeChannelConfig, active: boolean): ScopeChannelTrace => {
      if (!active || !ch.probeHole) return EMPTY_TRACE;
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

  const fgOutNet = uf.find(normalizeAnalogNode(fg.outHole!));
  const fgGndNet = uf.find(normalizeAnalogNode(fg.gndHole!));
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

  getIdx(fgOutNet);
  for (const comp of validComps) {
    for (const pin of comp.pins) {
      getIdx(uf.find(normalizeAnalogNode(analogPinToNodeId(pin))));
    }
  }
  const hasPsuCh1 = Boolean(
    psu?.powerOn && psu.outputOn && isValidAnalogHole(psu.ch1PosHole) && isValidAnalogHole(psu.ch1NegHole)
  );
  const hasPsuCh2 = Boolean(
    psu?.powerOn && psu.outputOn && isValidAnalogHole(psu.ch2PosHole) && isValidAnalogHole(psu.ch2NegHole)
  );
  if (hasPsuCh1) {
    getIdx(uf.find(normalizeAnalogNode(psu!.ch1PosHole!)));
    getIdx(uf.find(normalizeAnalogNode(psu!.ch1NegHole!)));
  }
  if (hasPsuCh2) {
    getIdx(uf.find(normalizeAnalogNode(psu!.ch2PosHole!)));
    getIdx(uf.find(normalizeAnalogNode(psu!.ch2NegHole!)));
  }

  const ch1Net = ch1Active ? uf.find(normalizeAnalogNode(ch1.probeHole!)) : null;
  const ch2Net = ch2Active ? uf.find(normalizeAnalogNode(ch2.probeHole!)) : null;
  const scopeGndNet = isValidAnalogHole(gndHole) ? uf.find(normalizeAnalogNode(gndHole!)) : refNet;

  const n = nodeIndex.size;
  if (n === 0) {
    return { ch1Trace: EMPTY_TRACE, ch2Trace: EMPTY_TRACE };
  }

  const ch1Idx = ch1Net ? getIdx(ch1Net) : -2;
  const ch2Idx = ch2Net ? getIdx(ch2Net) : -2;
  const gndIdx = getIdx(scopeGndNet);

  // Warm up for 2 full FG cycles before the displayed window so capacitors/clampers settle
  const dt = totalTimeSec / (numSamples - 1);
  const periodSec = 1 / Math.max(1, fg.frequencyHz);
  const warmupSec = Math.min(Math.max(2 * periodSec, totalTimeSec), 4 * periodSec);
  const warmupSteps = capacitors.length > 0 ? Math.min(200, Math.max(48, Math.round(warmupSec / dt))) : 0;
  const warmupDt = warmupSteps > 0 ? warmupSec / warmupSteps : dt;

  let prevVoltages = Array(n).fill(0);
  const conducting = new Set<string>();
  const zenerBreakdown = new Set<string>();
  const bjtActive = new Set<string>();
  const bjtSat = new Set<string>();

  const solveStep = (fgVolts: number, stepDt: number) => {
    const fgRInt = fg.load50Ohm ? 50 : 0.5;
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

      addSrc(fgOutNet, fgGndNet, fgVolts, fgRInt);

      for (const bat of batteries) {
        addSrc(
          uf.find(normalizeAnalogNode(analogPinToNodeId(bat.pins[0]))),
          uf.find(normalizeAnalogNode(analogPinToNodeId(bat.pins[1]))),
          BATTERY_VOLTS[bat.defId],
          0.5
        );
      }

      if (hasPsuCh1) {
        addSrc(
          uf.find(normalizeAnalogNode(psu!.ch1PosHole!)),
          uf.find(normalizeAnalogNode(psu!.ch1NegHole!)),
          psu!.ch1Volts,
          0.05
        );
      }
      if (hasPsuCh2) {
        addSrc(
          uf.find(normalizeAnalogNode(psu!.ch2PosHole!)),
          uf.find(normalizeAnalogNode(psu!.ch2NegHole!)),
          psu!.ch2Volts,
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

  const fgAmp = fg.amplitudeVpp / 2;
  for (let s = 0; s < warmupSteps; s++) {
    const t = phaseShiftSec - (warmupSteps - s) * warmupDt;
    const fgV = fg.dcOffsetV + fgAmp * evalWaveform(fg.waveform, t * fg.frequencyHz, fg.dutyPercent, s);
    solveStep(fgV, warmupDt);
  }

  const rawCh1: number[] = [];
  const rawCh2: number[] = [];
  for (let i = 0; i < numSamples; i++) {
    const t = (i / (numSamples - 1)) * totalTimeSec + phaseShiftSec;
    const fgV = fg.dcOffsetV + fgAmp * evalWaveform(fg.waveform, t * fg.frequencyHz, fg.dutyPercent, i);
    solveStep(fgV, dt);
    const vGnd = gndIdx >= 0 ? prevVoltages[gndIdx] : 0;
    if (ch1Active) {
      rawCh1.push((ch1Idx >= 0 ? prevVoltages[ch1Idx] : 0) - vGnd);
    }
    if (ch2Active) {
      rawCh2.push((ch2Idx >= 0 ? prevVoltages[ch2Idx] : 0) - vGnd);
    }
  }

  return {
    ch1Trace: ch1Active ? finalizeTrace(rawCh1, ch1.coupling, fg.frequencyHz) : EMPTY_TRACE,
    ch2Trace: ch2Active ? finalizeTrace(rawCh2, ch2.coupling, fg.frequencyHz) : EMPTY_TRACE,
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
