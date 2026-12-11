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

export interface AnalogWorkerDcRequest {
  type: 'SOLVE_DC_AND_DMM';
  id: number;
  components: PlacedAnalogComponent[];
  wires: JumperWire[];
  fg: FunctionGeneratorConfig;
  psu: PowerSupplyConfig;
  dmmMode: MultimeterMode;
  dmmSubMode: MultimeterSubMode;
  redProbe: string | null;
  comProbe: string | null;
}

export interface AnalogWorkerScopeRequest {
  type: 'SAMPLE_SCOPE';
  id: number;
  components: PlacedAnalogComponent[];
  wires: JumperWire[];
  fg: FunctionGeneratorConfig;
  psu: PowerSupplyConfig;
  scope: ScopeConfig;
  phaseShiftSec: number;
}

export type AnalogWorkerRequest =
  | AnalogWorkerDcRequest
  | AnalogWorkerScopeRequest;

export interface AnalogWorkerDcResponse {
  type: 'DC_AND_DMM_RESULT';
  id: number;
  ledGlows: Record<string, number>;
  psuCh1Amps: number;
  psuCh2Amps: number;
  dmmReading: MultimeterReading;
  shortWarning: string | null;
}

export interface AnalogWorkerScopeResponse {
  type: 'SCOPE_RESULT';
  id: number;
  ch1Trace: ScopeChannelTrace;
  ch2Trace: ScopeChannelTrace;
}

export type AnalogWorkerResponse =
  | AnalogWorkerDcResponse
  | AnalogWorkerScopeResponse;

self.onmessage = (event: MessageEvent<AnalogWorkerRequest>) => {
  const req = event.data;

  if (req.type === 'SOLVE_DC_AND_DMM') {
    const sol = solveAnalogDcCircuit(
      req.components,
      req.wires,
      undefined,
      req.fg,
      req.psu
    );
    const dmmReading = evaluateMultimeter(
      req.dmmMode,
      req.redProbe,
      req.comProbe,
      req.components,
      req.wires,
      req.dmmSubMode,
      req.fg,
      req.psu
    );
    const res: AnalogWorkerDcResponse = {
      type: 'DC_AND_DMM_RESULT',
      id: req.id,
      ledGlows: sol.ledGlows,
      psuCh1Amps: sol.psuCh1Amps ?? 0,
      psuCh2Amps: sol.psuCh2Amps ?? 0,
      dmmReading,
      shortWarning: sol.shortWarning ?? null,
    };
    self.postMessage(res);
    return;
  }

  if (req.type === 'SAMPLE_SCOPE') {
    const { ch1Trace, ch2Trace } = sampleScopePair(
      req.scope.ch1,
      req.scope.ch2,
      req.scope.gndHole,
      req.scope.timePerDivSec,
      req.phaseShiftSec,
      req.components,
      req.wires,
      req.fg,
      req.psu
    );
    const res: AnalogWorkerScopeResponse = {
      type: 'SCOPE_RESULT',
      id: req.id,
      ch1Trace,
      ch2Trace,
    };
    self.postMessage(res);
  }
};
