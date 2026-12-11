import type { JumperWire } from '../../ic-trainer/types/trainer';
import type { FunctionGeneratorConfig } from '../components/FunctionGeneratorInstrument';
import type { PowerSupplyConfig } from '../components/PowerSupplyInstrument';
import type { PlacedAnalogComponent } from '../types/analog';
import {
  evaluateMultimeter,
  solveAnalogDcCircuit,
} from './analogSolver';
import type {
  MultimeterMode,
  MultimeterReading,
  MultimeterSubMode,
} from './analogSolver';
import { sampleScopePair } from './oscilloscopeEngine';
import type { ScopeChannelTrace, ScopeConfig } from './oscilloscopeEngine';
import {
  evaluateDmmAcWasm,
  initWasmSolver,
  solveDcWasm,
  solveTransientWasm,
} from './wasmSolver';
import type { DcSolveResult } from './wasmSolver';

export type AnalogWorkerRequest =
  | {
      type: 'SOLVE_DC_AND_DMM';
      id: number;
      components: PlacedAnalogComponent[];
      wires: JumperWire[];
      fg: FunctionGeneratorConfig;
      fg2: FunctionGeneratorConfig;
      psu: PowerSupplyConfig;
      psu2: PowerSupplyConfig;
      dmmMode: MultimeterMode;
      dmmSubMode: MultimeterSubMode;
      redProbe: string | null;
      comProbe: string | null;
      dmm2Mode: MultimeterMode;
      dmm2SubMode: MultimeterSubMode;
      red2Probe: string | null;
      com2Probe: string | null;
    }
  | {
      type: 'SAMPLE_SCOPE';
      id: number;
      components: PlacedAnalogComponent[];
      wires: JumperWire[];
      fg: FunctionGeneratorConfig;
      fg2: FunctionGeneratorConfig;
      psu: PowerSupplyConfig;
      psu2: PowerSupplyConfig;
      scope: ScopeConfig;
      phaseShiftSec: number;
    };

export type AnalogWorkerResponse =
  | {
      type: 'DC_AND_DMM_RESULT';
      id: number;
      ledGlows: Record<string, number>;
      psuCh1Amps: number;
      psuCh2Amps: number;
      psu2Ch1Amps: number;
      psu2Ch2Amps: number;
      dmmReading: MultimeterReading;
      dmm2Reading: MultimeterReading;
      shortWarning: string | null;
    }
  | {
      type: 'SCOPE_RESULT';
      id: number;
      ch1Trace: ScopeChannelTrace;
      ch2Trace: ScopeChannelTrace;
    };

let pendingDcMsg: Extract<AnalogWorkerRequest, { type: 'SOLVE_DC_AND_DMM' }> | null = null;
let pendingScopeMsg: Extract<AnalogWorkerRequest, { type: 'SAMPLE_SCOPE' }> | null = null;

function handleDcAndDmm(msg: Extract<AnalogWorkerRequest, { type: 'SOLVE_DC_AND_DMM' }>) {
  const wasmSol: DcSolveResult | null = solveDcWasm(
    msg.components,
    msg.wires,
    msg.fg,
    msg.psu,
    msg.fg2,
    msg.psu2
  );
  if (!wasmSol) {
    pendingDcMsg = msg;
  }

  const sol =
    wasmSol ??
    solveAnalogDcCircuit(
      msg.components,
      msg.wires,
      undefined,
      msg.fg,
      msg.psu,
      [msg.fg2],
      [msg.psu2]
    );

  const makeDmmOptions = (redHole: string | null, comHole: string | null) => ({
    preSolvedDc: wasmSol ?? undefined,
    solveDcWithShunt: (shunt: { a: string; b: string; ohms: number }) =>
      solveDcWasm(msg.components, msg.wires, msg.fg, msg.psu, msg.fg2, msg.psu2, shunt),
    sampleAcRms: (mode: 'VOLT' | 'MV' | 'AMP') =>
      redHole && comHole
        ? evaluateDmmAcWasm(
            mode,
            redHole,
            comHole,
            msg.components,
            msg.wires,
            msg.fg,
            msg.psu,
            msg.fg2,
            msg.psu2
          )
        : null,
  });

  const dmmReading = evaluateMultimeter(
    msg.dmmMode,
    msg.redProbe,
    msg.comProbe,
    msg.components,
    msg.wires,
    msg.dmmSubMode,
    msg.fg,
    msg.psu,
    [msg.fg2],
    [msg.psu2],
    makeDmmOptions(msg.redProbe, msg.comProbe)
  );
  const dmm2Reading = evaluateMultimeter(
    msg.dmm2Mode,
    msg.red2Probe,
    msg.com2Probe,
    msg.components,
    msg.wires,
    msg.dmm2SubMode,
    msg.fg,
    msg.psu,
    [msg.fg2],
    [msg.psu2],
    makeDmmOptions(msg.red2Probe, msg.com2Probe)
  );

  const resp: AnalogWorkerResponse = {
    type: 'DC_AND_DMM_RESULT',
    id: msg.id,
    ledGlows: sol.ledGlows,
    psuCh1Amps: sol.psuCh1Amps ?? 0,
    psuCh2Amps: sol.psuCh2Amps ?? 0,
    psu2Ch1Amps: sol.extraPsuAmps?.[0]?.ch1 ?? 0,
    psu2Ch2Amps: sol.extraPsuAmps?.[0]?.ch2 ?? 0,
    dmmReading,
    dmm2Reading,
    shortWarning: sol.shortWarning ?? null,
  };
  self.postMessage(resp);
}

function handleSampleScope(msg: Extract<AnalogWorkerRequest, { type: 'SAMPLE_SCOPE' }>) {
  const wasmTraces = solveTransientWasm(
    msg.components,
    msg.wires,
    msg.fg,
    msg.psu,
    msg.scope,
    msg.phaseShiftSec,
    msg.fg2,
    msg.psu2
  );
  if (!wasmTraces) {
    pendingScopeMsg = msg;
  }

  const { ch1Trace, ch2Trace } =
    wasmTraces ??
    sampleScopePair(
      msg.scope.ch1,
      msg.scope.ch2,
      null,
      msg.scope.timePerDivSec,
      msg.phaseShiftSec,
      msg.components,
      msg.wires,
      msg.fg,
      msg.psu,
      undefined,
      [msg.fg2],
      [msg.psu2]
    );

  const resp: AnalogWorkerResponse = {
    type: 'SCOPE_RESULT',
    id: msg.id,
    ch1Trace,
    ch2Trace,
  };
  self.postMessage(resp);
}

void initWasmSolver().then((ready) => {
  if (!ready) return;
  if (pendingDcMsg) {
    const msg = pendingDcMsg;
    pendingDcMsg = null;
    handleDcAndDmm(msg);
  }
  if (pendingScopeMsg) {
    const msg = pendingScopeMsg;
    pendingScopeMsg = null;
    handleSampleScope(msg);
  }
});

self.onmessage = (e: MessageEvent<AnalogWorkerRequest>) => {
  const msg = e.data;
  if (msg.type === 'SOLVE_DC_AND_DMM') {
    handleDcAndDmm(msg);
  } else if (msg.type === 'SAMPLE_SCOPE') {
    handleSampleScope(msg);
  }
};
