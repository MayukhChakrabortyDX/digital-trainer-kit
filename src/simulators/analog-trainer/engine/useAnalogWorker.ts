import { useEffect, useRef, useState } from 'react';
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
import type { AnalogWorkerResponse } from './analogWorker';
import { sampleScopePair } from './oscilloscopeEngine';
import type { ScopeChannelTrace, ScopeConfig } from './oscilloscopeEngine';

const EMPTY_TRACE: ScopeChannelTrace = {
  samples: Array(120).fill(0),
  vpp: 0,
  vmax: 0,
  vmin: 0,
  vavg: 0,
  freqHz: 0,
};

const INITIAL_DMM: MultimeterReading = {
  display: 'OL',
  unit: 'Ω',
  subLabel: 'RESISTANCE',
  numericValue: null,
  barPercent: 0,
};

export function useAnalogDcWorker(params: {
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
}) {
  const [state, setState] = useState<{
    ledGlows: Record<string, number>;
    psuCh1Amps: number;
    psuCh2Amps: number;
    psu2Ch1Amps: number;
    psu2Ch2Amps: number;
    dmmReading: MultimeterReading;
    dmm2Reading: MultimeterReading;
    shortWarning: string | null;
  }>({
    ledGlows: {},
    psuCh1Amps: 0,
    psuCh2Amps: 0,
    psu2Ch1Amps: 0,
    psu2Ch2Amps: 0,
    dmmReading: INITIAL_DMM,
    dmm2Reading: INITIAL_DMM,
    shortWarning: null,
  });

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef<number>(0);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('./analogWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (e: MessageEvent<AnalogWorkerResponse>) => {
      const msg = e.data;
      if (msg.type === 'DC_AND_DMM_RESULT' && msg.id === reqIdRef.current) {
        setState({
          ledGlows: msg.ledGlows,
          psuCh1Amps: msg.psuCh1Amps,
          psuCh2Amps: msg.psuCh2Amps,
          psu2Ch1Amps: msg.psu2Ch1Amps,
          psu2Ch2Amps: msg.psu2Ch2Amps,
          dmmReading: msg.dmmReading,
          dmm2Reading: msg.dmm2Reading,
          shortWarning: msg.shortWarning,
        });
      }
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const id = ++reqIdRef.current;
    const worker = workerRef.current;
    if (worker) {
      worker.postMessage({
        type: 'SOLVE_DC_AND_DMM',
        id,
        components: params.components,
        wires: params.wires,
        fg: params.fg,
        fg2: params.fg2,
        psu: params.psu,
        psu2: params.psu2,
        dmmMode: params.dmmMode,
        dmmSubMode: params.dmmSubMode,
        redProbe: params.redProbe,
        comProbe: params.comProbe,
        dmm2Mode: params.dmm2Mode,
        dmm2SubMode: params.dmm2SubMode,
        red2Probe: params.red2Probe,
        com2Probe: params.com2Probe,
      });
      return;
    }

    // Fallback when Worker is unavailable
    const sol = solveAnalogDcCircuit(
      params.components,
      params.wires,
      undefined,
      params.fg,
      params.psu,
      [params.fg2],
      [params.psu2]
    );
    const dmmReading = evaluateMultimeter(
      params.dmmMode,
      params.redProbe,
      params.comProbe,
      params.components,
      params.wires,
      params.dmmSubMode,
      params.fg,
      params.psu,
      [params.fg2],
      [params.psu2]
    );
    const dmm2Reading = evaluateMultimeter(
      params.dmm2Mode,
      params.red2Probe,
      params.com2Probe,
      params.components,
      params.wires,
      params.dmm2SubMode,
      params.fg,
      params.psu,
      [params.fg2],
      [params.psu2]
    );
    setState({
      ledGlows: sol.ledGlows,
      psuCh1Amps: sol.psuCh1Amps ?? 0,
      psuCh2Amps: sol.psuCh2Amps ?? 0,
      psu2Ch1Amps: sol.extraPsuAmps?.[0]?.ch1 ?? 0,
      psu2Ch2Amps: sol.extraPsuAmps?.[0]?.ch2 ?? 0,
      dmmReading,
      dmm2Reading,
      shortWarning: sol.shortWarning ?? null,
    });
  }, [
    params.components,
    params.wires,
    params.fg,
    params.fg2,
    params.psu,
    params.psu2,
    params.dmmMode,
    params.dmmSubMode,
    params.redProbe,
    params.comProbe,
    params.dmm2Mode,
    params.dmm2SubMode,
    params.red2Probe,
    params.com2Probe,
  ]);

  return state;
}

export function useAnalogScopeWorker(params: {
  enabled: boolean;
  components: PlacedAnalogComponent[];
  wires: JumperWire[];
  fg: FunctionGeneratorConfig;
  fg2: FunctionGeneratorConfig;
  psu: PowerSupplyConfig;
  psu2: PowerSupplyConfig;
  scope: ScopeConfig;
  phaseShiftSec: number;
}) {
  const [traces, setTraces] = useState<{
    ch1Trace: ScopeChannelTrace;
    ch2Trace: ScopeChannelTrace;
  }>({
    ch1Trace: EMPTY_TRACE,
    ch2Trace: EMPTY_TRACE,
  });

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef<number>(0);

  useEffect(() => {
    if (!params.enabled || typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('./analogWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (e: MessageEvent<AnalogWorkerResponse>) => {
      const msg = e.data;
      if (msg.type === 'SCOPE_RESULT' && msg.id === reqIdRef.current) {
        setTraces({
          ch1Trace: msg.ch1Trace,
          ch2Trace: msg.ch2Trace,
        });
      }
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [params.enabled]);

  useEffect(() => {
    if (!params.enabled) return;
    const id = ++reqIdRef.current;
    const worker = workerRef.current;
    if (worker) {
      worker.postMessage({
        type: 'SAMPLE_SCOPE',
        id,
        components: params.components,
        wires: params.wires,
        fg: params.fg,
        fg2: params.fg2,
        psu: params.psu,
        psu2: params.psu2,
        scope: params.scope,
        phaseShiftSec: params.phaseShiftSec,
      });
      return;
    }

    setTraces(
      sampleScopePair(
        params.scope.ch1,
        params.scope.ch2,
        null,
        params.scope.timePerDivSec,
        params.phaseShiftSec,
        params.components,
        params.wires,
        params.fg,
        params.psu,
        undefined,
        [params.fg2],
        [params.psu2]
      )
    );
  }, [
    params.enabled,
    params.components,
    params.wires,
    params.fg,
    params.fg2,
    params.psu,
    params.psu2,
    params.scope,
    params.phaseShiftSec,
  ]);

  return traces;
}
