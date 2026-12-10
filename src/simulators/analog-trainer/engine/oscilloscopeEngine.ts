import type { JumperWire } from '../../ic-trainer/types/trainer';
import type { FunctionGeneratorConfig, WaveformType } from '../components/FunctionGeneratorInstrument';
import type { PlacedAnalogComponent } from '../types/analog';
import {
  analogPinToNodeId,
  normalizeAnalogNode,
  solveAnalogDcCircuit,
} from './analogSolver';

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

const RES_OHMS: Record<string, number> = {
  'r-100': 100,
  'r-470': 470,
  'r-1k': 1000,
  'r-4k7': 4700,
  'r-10k': 10000,
};

const CAP_FARADS: Record<string, number> = {
  'c-100n': 100e-9,
  'c-10u': 10e-6,
  'c-100u': 100e-6,
};

function buildNetMap(wires: JumperWire[]): (raw: string) => string {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let p = parent.get(x);
    if (!p) {
      parent.set(x, x);
      return x;
    }
    while (p !== parent.get(p)) p = parent.get(p)!;
    return p;
  };
  for (const w of wires) {
    const a = find(normalizeAnalogNode(w.from));
    const b = find(normalizeAnalogNode(w.to));
    if (a !== b) parent.set(a, b);
  }
  return (raw: string) => find(normalizeAnalogNode(raw));
}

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

export function sampleScopeChannel(
  ch: ScopeChannelConfig,
  gndHole: string | null,
  timePerDivSec: number,
  phaseShiftSec: number,
  components: PlacedAnalogComponent[],
  wires: JumperWire[],
  fg: FunctionGeneratorConfig
): ScopeChannelTrace {
  const numSamples = 120;
  const totalTimeSec = timePerDivSec * 10;

  if (!ch.enabled || !ch.probeHole || ch.coupling === 'GND') {
    return {
      samples: Array(numSamples).fill(0),
      vpp: 0,
      vmax: 0,
      vmin: 0,
      vavg: 0,
      freqHz: 0,
    };
  }

  const getNet = buildNetMap(wires);
  const probeNet = getNet(ch.probeHole);
  const gndNet = gndHole ? getNet(gndHole) : null;

  if (gndNet && probeNet === gndNet) {
    return {
      samples: Array(numSamples).fill(0),
      vpp: 0,
      vmax: 0,
      vmin: 0,
      vavg: 0,
      freqHz: 0,
    };
  }

  // DC component from batteries & FG DC offset
  const dcSol = solveAnalogDcCircuit(components, wires, undefined, fg);
  const vProbeDc = dcSol.getNodeVoltage(ch.probeHole);
  const vGndDc = gndHole ? dcSol.getNodeVoltage(gndHole) : 0;
  const dcVal =
    vProbeDc !== null && vGndDc !== null ? vProbeDc - vGndDc : 0;

  // Check if probe is coupled to the Function Generator AC signal
  let acGain = 0;
  let acPhaseRad = 0;
  let halfWaveRectified = false;

  if (fg.outputOn && fg.outHole && fg.gndHole) {
    const fgOutNet = getNet(fg.outHole);
    const fgGndNet = getNet(fg.gndHole);

    if (probeNet === fgOutNet) {
      acGain = 1;
    } else if (probeNet !== fgGndNet) {
      // Check simple series diode / resistor divider / RC filter from fgOutNet -> probeNet -> fgGndNet
      let rSeries = 0;
      let rShunt = 0;
      let cShunt = 0;
      for (const comp of components) {
        if (comp.pins.length < 2) continue;
        const n0 = getNet(analogPinToNodeId(comp.pins[0]));
        const n1 = getNet(analogPinToNodeId(comp.pins[1]));
        if (comp.defId in RES_OHMS) {
          const r = RES_OHMS[comp.defId];
          if ((n0 === fgOutNet && n1 === probeNet) || (n1 === fgOutNet && n0 === probeNet)) {
            rSeries = rSeries === 0 ? r : (rSeries * r) / (rSeries + r);
          } else if (
            (n0 === probeNet && n1 === fgGndNet) ||
            (n1 === probeNet && n0 === fgGndNet)
          ) {
            rShunt = rShunt === 0 ? r : (rShunt * r) / (rShunt + r);
          }
        } else if (comp.defId in CAP_FARADS) {
          const c = CAP_FARADS[comp.defId];
          if ((n0 === probeNet && n1 === fgGndNet) || (n1 === probeNet && n0 === fgGndNet)) {
            cShunt += c;
          }
        } else if (comp.defId.startsWith('d-') || comp.defId.startsWith('led-')) {
          if (n0 === fgOutNet && n1 === probeNet) {
            halfWaveRectified = true;
            acGain = 1;
          }
        }
      }

      if (rSeries > 0 && rShunt > 0) {
        acGain = rShunt / (rSeries + rShunt);
      } else if (rSeries > 0 && cShunt > 0) {
        const omega = 2 * Math.PI * fg.frequencyHz;
        const rc = rSeries * cShunt;
        acGain = 1 / Math.sqrt(1 + (omega * rc) ** 2);
        acPhaseRad = -Math.atan(omega * rc);
      } else if (rSeries > 0 && rShunt === 0 && cShunt === 0) {
        acGain = 1;
      }
    }
  }

  const samples: number[] = [];
  const acAmp = (fg.amplitudeVpp / 2) * acGain;
  let vmin = Infinity;
  let vmax = -Infinity;
  let sum = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = (i / (numSamples - 1)) * totalTimeSec + phaseShiftSec;
    const phase = t * fg.frequencyHz + acPhaseRad / (Math.PI * 2);
    let ac = acAmp > 0 ? acAmp * evalWaveform(fg.waveform, phase, fg.dutyPercent, i) : 0;
    if (halfWaveRectified) {
      ac = Math.max(0, ac - 0.7);
    }
    const val = ch.coupling === 'AC' ? ac : dcVal + ac;
    samples.push(val);
    if (val < vmin) vmin = val;
    if (val > vmax) vmax = val;
    sum += val;
  }

  return {
    samples,
    vpp: vmax - vmin,
    vmax,
    vmin,
    vavg: sum / numSamples,
    freqHz: acAmp > 0.01 ? fg.frequencyHz : 0,
  };
}
