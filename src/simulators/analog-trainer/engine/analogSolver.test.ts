import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import type { FunctionGeneratorConfig } from '../components/FunctionGeneratorInstrument';
import type { PowerSupplyConfig } from '../components/PowerSupplyInstrument';
import type { PlacedAnalogComponent } from '../types/analog';
import { evaluateMultimeter, isValidAnalogHole, normalizeAnalogNode, solveAnalogDcCircuit } from './analogSolver';
import { sampleScopeChannel, sampleScopePair } from './oscilloscopeEngine';
import { evaluateDmmAcWasm, initWasmSolverFromBytes, solveDcWasm, solveTransientWasm } from './wasmSolver';

const DEFAULT_FG: FunctionGeneratorConfig = {
  outputOn: false,
  waveform: 'SINE',
  frequencyHz: 1000,
  amplitudeVpp: 5,
  dcOffsetV: 0,
  dutyPercent: 50,
  load50Ohm: false,
  sweepOn: false,
  outHole: null,
  gndHole: null,
};

const makePsu = (overrides: Partial<PowerSupplyConfig> = {}): PowerSupplyConfig => ({
  powerOn: true,
  outputOn: true,
  activeChannel: 'CH1',
  trackingMode: 'INDEP',
  ocpEnabled: false,
  ch1Volts: 5.0,
  ch1CurrentLimit: 2.0,
  ch2Volts: 12.0,
  ch2CurrentLimit: 2.0,
  ch1PosHole: null,
  ch1NegHole: null,
  ch2PosHole: null,
  ch2NegHole: null,
  ...overrides,
});

describe('Analog DC Power Supply & Instrument Integration', () => {
  it('Multimeter measures PSU CH1 5.00V across breadboard rails', () => {
    const psu = makePsu({
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:top+:1',
      ch1NegHole: 'bb1:top-:1',
    });

    const reading = evaluateMultimeter(
      'VOLT',
      'bb1:top+:20',
      'bb1:top-:20',
      [],
      [],
      'PRIMARY',
      DEFAULT_FG,
      psu
    );

    expect(reading.numericValue).not.toBeNull();
    expect(reading.numericValue!).toBeCloseTo(5.0, 2);
  });

  it('Multimeter measures PSU CH2 12.00V across terminal columns', () => {
    const psu = makePsu({
      ch2Volts: 12.0,
      ch2PosHole: 'bb1:A:5',
      ch2NegHole: 'bb1:A:10',
    });

    const reading = evaluateMultimeter(
      'VOLT',
      'bb1:D:5',
      'bb1:D:10',
      [],
      [],
      'PRIMARY',
      DEFAULT_FG,
      psu
    );

    expect(reading.numericValue).not.toBeNull();
    expect(reading.numericValue!).toBeCloseTo(12.0, 2);
  });

  it('PSU drives a 1k resistor and Multimeter measures ~5mA in AMP mode', () => {
    const psu = makePsu({
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:A:1',
      ch1NegHole: 'bb1:A:10',
    });
    const resistor: PlacedAnalogComponent = {
      id: 'r1',
      defId: 'r-1k',
      pins: [
        { board: 1, row: 'B', col: 1 },
        { board: 1, row: 'B', col: 5 },
      ],
    };

    const reading = evaluateMultimeter(
      'AMP',
      'bb1:C:5',
      'bb1:C:10',
      [resistor],
      [],
      'PRIMARY',
      DEFAULT_FG,
      psu
    );

    expect(reading.numericValue).not.toBeNull();
    expect(reading.numericValue!).toBeCloseTo(5.0, 1);
  });

  it('Oscilloscope samples PSU CH1 5.00V in DC coupling using precomputed dcSolution', () => {
    const psu = makePsu({
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:A:2',
      ch1NegHole: 'bb1:A:8',
    });

    const dcSol = solveAnalogDcCircuit([], [], undefined, DEFAULT_FG, psu);
    const trace = sampleScopeChannel(
      {
        enabled: true,
        voltsPerDiv: 2,
        offsetDiv: 0,
        coupling: 'DC',
        probeHole: 'bb1:C:2',
      },
      'bb1:C:8',
      250e-6,
      0,
      [],
      [],
      DEFAULT_FG,
      dcSol
    );

    expect(trace.vavg).toBeCloseTo(5.0, 2);
  });

  it('Returns 0V when PSU output is switched OFF', () => {
    const psu = makePsu({
      outputOn: false,
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:A:1',
      ch1NegHole: 'bb1:A:5',
    });

    const reading = evaluateMultimeter(
      'VOLT',
      'bb1:B:1',
      'bb1:B:5',
      [],
      [],
      'PRIMARY',
      DEFAULT_FG,
      psu
    );

    expect(reading.numericValue ?? 0).toBeCloseTo(0, 3);
  });

  it('Models forward-biased LED anode drop positively and lights LED', () => {
    const psu = makePsu({
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:A:1',
      ch1NegHole: 'bb1:A:10',
    });
    const resistor: PlacedAnalogComponent = {
      id: 'r1',
      defId: 'r-1k',
      pins: [
        { board: 1, row: 'B', col: 1 },
        { board: 1, row: 'B', col: 5 },
      ],
    };
    const led: PlacedAnalogComponent = {
      id: 'led1',
      defId: 'led-red',
      pins: [
        { board: 1, row: 'C', col: 5 },
        { board: 1, row: 'C', col: 10 },
      ],
    };

    const sol = solveAnalogDcCircuit([resistor, led], [], undefined, DEFAULT_FG, psu);
    const vAnode = sol.getNodeVoltage('bb1:D:5');
    expect(vAnode).not.toBeNull();
    expect(vAnode!).toBeGreaterThan(1.9);
    expect(vAnode!).toBeLessThan(2.2);
    expect(sol.ledGlows.led1).toBeGreaterThan(0);
  });

  it('Clamps reverse-biased 5.1V Zener diode regulator', () => {
    const psu = makePsu({
      ch1Volts: 12.0,
      ch1PosHole: 'bb1:A:1',
      ch1NegHole: 'bb1:A:10',
    });
    const resistor: PlacedAnalogComponent = {
      id: 'r1',
      defId: 'r-1k',
      pins: [
        { board: 1, row: 'B', col: 1 },
        { board: 1, row: 'B', col: 5 },
      ],
    };
    // Reverse-biased: anode at col 10 (GND), cathode at col 5 (+12V via 1k)
    const zener: PlacedAnalogComponent = {
      id: 'z1',
      defId: 'd-zener',
      pins: [
        { board: 1, row: 'C', col: 10 },
        { board: 1, row: 'C', col: 5 },
      ],
    };

    const sol = solveAnalogDcCircuit([resistor, zener], [], undefined, DEFAULT_FG, psu);
    const vCathode = sol.getNodeVoltage('bb1:D:5');
    expect(vCathode).not.toBeNull();
    expect(vCathode!).toBeGreaterThan(5.05);
    expect(vCathode!).toBeLessThan(5.35);
  });

  it('Multimeter AC V measures RMS across a Function Generator resistor divider', () => {
    const fg: FunctionGeneratorConfig = {
      ...DEFAULT_FG,
      outputOn: true,
      waveform: 'SINE',
      amplitudeVpp: 10,
      outHole: 'bb1:A:1',
      gndHole: 'bb1:A:10',
    };
    const rTop: PlacedAnalogComponent = {
      id: 'r1',
      defId: 'r-1k',
      pins: [
        { board: 1, row: 'B', col: 1 },
        { board: 1, row: 'B', col: 5 },
      ],
    };
    const rBot: PlacedAnalogComponent = {
      id: 'r2',
      defId: 'r-1k',
      pins: [
        { board: 1, row: 'C', col: 5 },
        { board: 1, row: 'C', col: 10 },
      ],
    };

    const reading = evaluateMultimeter(
      'VOLT',
      'bb1:D:5',
      'bb1:D:10',
      [rTop, rBot],
      [],
      'SECONDARY',
      fg
    );

    expect(reading.numericValue).not.toBeNull();
    expect(reading.numericValue!).toBeCloseTo(2.5 / Math.SQRT2, 2);
  });

  it('Oscilloscope AC coupling removes DC average from half-wave rectified signal', () => {
    const fg: FunctionGeneratorConfig = {
      ...DEFAULT_FG,
      outputOn: true,
      waveform: 'SINE',
      frequencyHz: 1000,
      amplitudeVpp: 10,
      outHole: 'bb1:A:1',
      gndHole: 'bb1:A:10',
    };
    const diode: PlacedAnalogComponent = {
      id: 'd1',
      defId: 'd-1n4007',
      pins: [
        { board: 1, row: 'B', col: 1 },
        { board: 1, row: 'B', col: 5 },
      ],
    };

    const trace = sampleScopeChannel(
      {
        enabled: true,
        voltsPerDiv: 2,
        offsetDiv: 0,
        coupling: 'AC',
        probeHole: 'bb1:C:5',
      },
      'bb1:C:10',
      200e-6,
      0,
      [diode],
      [],
      fg
    );

    expect(Math.abs(trace.vavg)).toBeLessThan(0.05);
  });

  it('Oscilloscope models a DC-biased diode clamper (12Vpp square + 10uF cap + 1N4007 + 4V bias)', () => {
    const psu = makePsu({
      ch1Volts: 4.0,
      ch1PosHole: 'bb1:J:18',
      ch1NegHole: 'bb1:bot-:18',
    });
    const fg: FunctionGeneratorConfig = {
      ...DEFAULT_FG,
      outputOn: true,
      waveform: 'SQUARE',
      frequencyHz: 1000,
      amplitudeVpp: 12,
      outHole: 'bb1:A:6',
      gndHole: 'bb1:bot-:6',
    };
    const cap: PlacedAnalogComponent = {
      id: 'c1',
      defId: 'c-10u',
      pins: [
        { board: 1, row: 'B', col: 6 },
        { board: 1, row: 'B', col: 14 },
      ],
    };
    // Positive clamper biased at +4V: anode on clamped output (col 14), cathode on +4V (col 18)
    const diode: PlacedAnalogComponent = {
      id: 'd1',
      defId: 'd-1n4007',
      pins: [
        { board: 1, row: 'C', col: 14 },
        { board: 1, row: 'F', col: 18 },
      ],
    };

    const dcSol = solveAnalogDcCircuit([cap, diode], [], undefined, fg, psu);
    const trace = sampleScopeChannel(
      {
        enabled: true,
        voltsPerDiv: 5,
        offsetDiv: 0,
        coupling: 'DC',
        probeHole: 'bb1:A:14',
      },
      'bb1:bot-:20',
      250e-6,
      0,
      [cap, diode],
      [],
      fg,
      dcSol,
      psu
    );

    expect(trace.vpp).toBeCloseTo(12.0, 1);
    expect(trace.vmax).toBeCloseTo(4.7, 1);
    expect(trace.vmin).toBeCloseTo(-7.3, 1);
  });

  it('Models 2N2222 NPN BJT saturation switch and 2N2907 PNP BJT switch', () => {
    const psu = makePsu({
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:top+:1',
      ch1NegHole: 'bb1:top-:1',
    });
    const rb: PlacedAnalogComponent = {
      id: 'rb',
      defId: 'r-10k',
      pins: [
        { board: 1, row: 'top+', col: 5 },
        { board: 1, row: 'B', col: 11 },
      ],
    };
    const rc: PlacedAnalogComponent = {
      id: 'rc',
      defId: 'r-1k',
      pins: [
        { board: 1, row: 'top+', col: 8 },
        { board: 1, row: 'B', col: 12 },
      ],
    };
    const npn: PlacedAnalogComponent = {
      id: 'q1',
      defId: 'q-2n2222',
      pins: [
        { board: 1, row: 'C', col: 10 }, // E
        { board: 1, row: 'C', col: 11 }, // B
        { board: 1, row: 'C', col: 12 }, // C
      ],
    };
    const emitterWire = { id: 'w-e', from: 'bb1:D:10', to: 'bb1:top-:10', color: '#000' };

    const solNpn = solveAnalogDcCircuit([rb, rc, npn], [emitterWire], undefined, DEFAULT_FG, psu);
    const vColNpn = solNpn.getNodeVoltage('bb1:D:12');
    expect(vColNpn).not.toBeNull();
    expect(vColNpn!).toBeLessThan(0.5);

    // PNP 2N2907: E at +5V, B pulled to GND via 10k, C pulled to GND via 1k
    const rbPnp: PlacedAnalogComponent = {
      id: 'rb2',
      defId: 'r-10k',
      pins: [
        { board: 1, row: 'top-', col: 20 },
        { board: 1, row: 'B', col: 21 },
      ],
    };
    const rcPnp: PlacedAnalogComponent = {
      id: 'rc2',
      defId: 'r-1k',
      pins: [
        { board: 1, row: 'top-', col: 25 },
        { board: 1, row: 'B', col: 22 },
      ],
    };
    const pnp: PlacedAnalogComponent = {
      id: 'q2',
      defId: 'q-2n2907',
      pins: [
        { board: 1, row: 'C', col: 20 }, // E
        { board: 1, row: 'C', col: 21 }, // B
        { board: 1, row: 'C', col: 22 }, // C
      ],
    };
    const eWire2 = { id: 'w-e2', from: 'bb1:D:20', to: 'bb1:top+:20', color: '#f00' };

    const solPnp = solveAnalogDcCircuit([rbPnp, rcPnp, pnp], [eWire2], undefined, DEFAULT_FG, psu);
    const vColPnp = solPnp.getNodeVoltage('bb1:D:22');
    expect(vColPnp).not.toBeNull();
    expect(vColPnp!).toBeGreaterThan(4.5);
  });

  it('Validates breadboard hole IDs strictly', () => {
    expect(isValidAnalogHole('bb1:A:1')).toBe(true);
    expect(isValidAnalogHole('bb2:J:50')).toBe(true);
    expect(isValidAnalogHole('bb1:top+:40')).toBe(true);
    expect(isValidAnalogHole('bb3:A:1')).toBe(false);
    expect(isValidAnalogHole('bb1:Z:1')).toBe(false);
    expect(isValidAnalogHole('bb1:A:51')).toBe(false);
    expect(isValidAnalogHole('bb1:top+:41')).toBe(false);
    expect(isValidAnalogHole(null)).toBe(false);
  });

  it('Oscilloscope measures independent ground references for CH1 and CH2', () => {
    const psu = makePsu({
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:A:1',
      ch1NegHole: 'bb1:A:10',
      ch2Volts: 12.0,
      ch2PosHole: 'bb1:F:20',
      ch2NegHole: 'bb1:A:10',
    });

    const dcSol = solveAnalogDcCircuit([], [], undefined, DEFAULT_FG, psu);
    const { ch1Trace, ch2Trace } = sampleScopePair(
      {
        enabled: true,
        voltsPerDiv: 2,
        offsetDiv: 0,
        coupling: 'DC',
        probeHole: 'bb1:B:1',
        gndHole: 'bb1:B:10', // 5V - 0V = +5V
      },
      {
        enabled: true,
        voltsPerDiv: 2,
        offsetDiv: 0,
        coupling: 'DC',
        probeHole: 'bb1:G:20',
        gndHole: 'bb1:B:1', // 12V - 5V = +7V
      },
      null,
      250e-6,
      0,
      [],
      [],
      DEFAULT_FG,
      psu,
      dcSol
    );

    expect(ch1Trace.vavg).toBeCloseTo(5.0, 2);
    expect(ch2Trace.vavg).toBeCloseTo(7.0, 2);
  });
});

describe('Rust WASM Analog Solver', () => {
  it('initializes from analog_solver.wasm and solves DC voltage divider + Zener clamp', async () => {
    const wasmBytes = readFileSync(new URL('./analog_solver.wasm', import.meta.url));
    const ready = await initWasmSolverFromBytes(wasmBytes);
    expect(ready).toBe(true);

    const psu = makePsu({
      ch1Volts: 10.0,
      ch1PosHole: 'bb1:top+:1',
      ch1NegHole: 'bb1:top-:1',
    });

    // 1kOhm from +10V to node A (col 5), Zener 5.1V reverse-biased from GND to node A
    const comps: PlacedAnalogComponent[] = [
      {
        id: 'r1',
        defId: 'r-1k',
        pins: [
          { board: 1, row: 'top+', col: 5 },
          { board: 1, row: 'A', col: 5 },
        ],
      },
      {
        id: 'dz1',
        defId: 'd-zener',
        pins: [
          { board: 1, row: 'top-', col: 5 }, // anode -> GND
          { board: 1, row: 'B', col: 5 },    // cathode -> node A
        ],
      },
    ];

    const sol = solveDcWasm(comps, [], DEFAULT_FG, psu);
    expect(sol).not.toBeNull();
    const vNodeA = sol!.nodeVoltages[normalizeAnalogNode('bb1:A:5')];
    // Note: Zener clamps near ~5.1V
    expect(vNodeA).toBeDefined();
    expect(vNodeA!).toBeGreaterThan(4.9);
    expect(vNodeA!).toBeLessThan(5.4);
  });

  it('solves LED forward voltage & glow in WASM', async () => {
    const wasmBytes = readFileSync(new URL('./analog_solver.wasm', import.meta.url));
    const ready = await initWasmSolverFromBytes(wasmBytes);
    expect(ready).toBe(true);

    const psu = makePsu({
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:top+:1',
      ch1NegHole: 'bb1:top-:1',
    });
    const comps: PlacedAnalogComponent[] = [
      {
        id: 'r1',
        defId: 'r-470',
        pins: [
          { board: 1, row: 'top+', col: 3 },
          { board: 1, row: 'A', col: 3 },
        ],
      },
      {
        id: 'led1',
        defId: 'led-red',
        pins: [
          { board: 1, row: 'B', col: 3 },
          { board: 1, row: 'top-', col: 3 },
        ],
      },
    ];

    const sol = solveDcWasm(comps, [], DEFAULT_FG, psu);
    expect(sol).not.toBeNull();
    expect(sol!.ledGlows.led1).toBeGreaterThan(0.5);
  });

  it('solves biased diode clamper transient accurately in WASM', async () => {
    const wasmBytes = readFileSync(new URL('./analog_solver.wasm', import.meta.url));
    const ready = await initWasmSolverFromBytes(wasmBytes);
    expect(ready).toBe(true);

    // 12Vpp 1kHz square wave -> 10uF cap -> diode to +4V PSU, output across 10k resistor to GND
    const fg: FunctionGeneratorConfig = {
      ...DEFAULT_FG,
      outputOn: true,
      waveform: 'SQUARE',
      frequencyHz: 1000,
      amplitudeVpp: 12,
      dcOffsetV: 0,
      outHole: 'bb1:A:1',
      gndHole: 'bb1:top-:1',
    };
    const psu = makePsu({
      ch1Volts: 4.0,
      ch1PosHole: 'bb1:top+:1',
      ch1NegHole: 'bb1:top-:2',
    });
    const comps: PlacedAnalogComponent[] = [
      {
        id: 'c1',
        defId: 'c-10u',
        pins: [
          { board: 1, row: 'B', col: 1 },
          { board: 1, row: 'B', col: 10 },
        ],
      },
      {
        id: 'd1',
        defId: 'd-1n4007',
        pins: [
          { board: 1, row: 'C', col: 10 }, // anode -> output
          { board: 1, row: 'top+', col: 10 }, // cathode -> +4V
        ],
      },
      {
        id: 'r1',
        defId: 'r-10k',
        pins: [
          { board: 1, row: 'D', col: 10 },
          { board: 1, row: 'top-', col: 10 },
        ],
      },
    ];

    const scopeRes = solveTransientWasm(
      comps,
      [],
      fg,
      psu,
      {
        run: true,
        timePerDivSec: 250e-6,
        triggerChannel: 'CH1',
        triggerEdge: 'RISING',
        triggerLevelV: 0,
        ch1: {
          enabled: true,
          voltsPerDiv: 2,
          offsetDiv: 0,
          coupling: 'DC',
          probeHole: 'bb1:E:10',
          gndHole: 'bb1:top-:1',
        },
        ch2: {
          enabled: true,
          voltsPerDiv: 2,
          offsetDiv: 0,
          coupling: 'DC',
          probeHole: 'bb1:E:1',
          gndHole: 'bb1:top-:1',
        },
      },
      0
    );

    expect(scopeRes).not.toBeNull();
    // Positive clamper with +4V bias: positive peak clamped near +4V + 0.7V = +4.7V, negative peak ~ -7.3V
    expect(scopeRes!.ch1Trace.vmax).toBeGreaterThan(4.2);
    expect(scopeRes!.ch1Trace.vmax).toBeLessThan(5.3);
    expect(scopeRes!.ch1Trace.vmin).toBeLessThan(-6.5);
    expect(scopeRes!.ch1Trace.vpp).toBeGreaterThan(11.0);
    expect(scopeRes!.ch2Trace.vpp).toBeCloseTo(12.0, 0);
  });

  it('computes true AC RMS voltage and current for nonlinear diode rectifier in WASM', async () => {
    const wasmBytes = readFileSync(new URL('./analog_solver.wasm', import.meta.url));
    const ready = await initWasmSolverFromBytes(wasmBytes);
    expect(ready).toBe(true);

    // 10Vpp 1kHz Sine -> 1N4007 -> 1kOhm load to GND
    const fg: FunctionGeneratorConfig = {
      ...DEFAULT_FG,
      outputOn: true,
      waveform: 'SINE',
      frequencyHz: 1000,
      amplitudeVpp: 10,
      dcOffsetV: 0,
      outHole: 'bb1:A:1',
      gndHole: 'bb1:top-:1',
    };
    const psu = makePsu({ powerOn: false, outputOn: false });
    const comps: PlacedAnalogComponent[] = [
      {
        id: 'd1',
        defId: 'd-1n4007',
        pins: [
          { board: 1, row: 'B', col: 1 },
          { board: 1, row: 'B', col: 5 },
        ],
      },
      {
        id: 'r1',
        defId: 'r-1k',
        pins: [
          { board: 1, row: 'C', col: 5 },
          { board: 1, row: 'top-', col: 5 },
        ],
      },
    ];

    const vRms = evaluateDmmAcWasm('VOLT', 'bb1:D:5', 'bb1:top-:5', comps, [], fg, psu);
    expect(vRms).not.toBeNull();
    // Half-wave rectified 5Vpk minus ~0.7V diode drop has AC RMS ~ 1.6-2.0V
    expect(vRms!).toBeGreaterThan(1.4);
    expect(vRms!).toBeLessThan(2.2);

    const iRmsMa = evaluateDmmAcWasm('AMP', 'bb1:D:5', 'bb1:top-:5', comps, [], fg, psu);
    expect(iRmsMa).not.toBeNull();
    expect(iRmsMa!).toBeGreaterThan(0);
  });

  it('initializes DC-biased large-tau RC coupling capacitor via SPICE .OP before transient', async () => {
    const wasmBytes = readFileSync(new URL('./analog_solver.wasm', import.meta.url));
    const ready = await initWasmSolverFromBytes(wasmBytes);
    expect(ready).toBe(true);

    // 5V PSU -> 1k + 1k divider -> 2.5V bias; 100uF coupling cap from FG (1Vpp sine) into divider midpoint
    const fg: FunctionGeneratorConfig = {
      ...DEFAULT_FG,
      outputOn: true,
      waveform: 'SINE',
      frequencyHz: 1000,
      amplitudeVpp: 2,
      dcOffsetV: 0,
      outHole: 'bb1:A:1',
      gndHole: 'bb1:top-:1',
    };
    const psu = makePsu({
      ch1Volts: 5.0,
      ch1PosHole: 'bb1:top+:1',
      ch1NegHole: 'bb1:top-:1',
    });
    const comps: PlacedAnalogComponent[] = [
      {
        id: 'r1',
        defId: 'r-10k',
        pins: [
          { board: 1, row: 'top+', col: 8 },
          { board: 1, row: 'A', col: 8 },
        ],
      },
      {
        id: 'r2',
        defId: 'r-10k',
        pins: [
          { board: 1, row: 'B', col: 8 },
          { board: 1, row: 'top-', col: 8 },
        ],
      },
      {
        id: 'c1',
        defId: 'c-100u',
        pins: [
          { board: 1, row: 'B', col: 1 },
          { board: 1, row: 'C', col: 8 },
        ],
      },
    ];

    const scopeRes = solveTransientWasm(
      comps,
      [],
      fg,
      psu,
      {
        running: true,
        timePerDivSec: 200e-6,
        triggerSource: 'CH1',
        triggerLevelV: 0,
        triggerEdge: 'RISING',
        ch1: {
          enabled: true,
          voltsPerDiv: 1,
          offsetDiv: 0,
          coupling: 'DC',
          probeHole: 'bb1:D:8',
          gndHole: 'bb1:top-:1',
        },
        ch2: {
          enabled: false,
          voltsPerDiv: 1,
          offsetDiv: 0,
          coupling: 'DC',
          probeHole: null,
          gndHole: null,
        },
      },
      0
    );
    expect(scopeRes).not.toBeNull();
    // Despite 100uF * 5k = 0.5s time constant, .OP pre-biases node D:8 right at 2.5V!
    expect(scopeRes!.ch1Trace.vavg).toBeGreaterThan(2.35);
    expect(scopeRes!.ch1Trace.vavg).toBeLessThan(2.65);
    expect(scopeRes!.ch1Trace.vpp).toBeGreaterThan(1.8);
  });

  it('solves voltage-divider biased 2N2222 NPN common-emitter amplifier DC & AC gain in WASM', async () => {
    const wasmBytes = readFileSync(new URL('./analog_solver.wasm', import.meta.url));
    const ready = await initWasmSolverFromBytes(wasmBytes);
    expect(ready).toBe(true);

    // 10V PSU; Bias: R1=10k (+10V to Base), R2=4.7k (Base to GND) => Vb ~ 3.0V
    // Emitter: Re=1k (Emitter to GND) => Ve ~ 2.35V => Ie ~ 2.35mA
    // Collector: Rc=1k (+10V to Collector) => Vc ~ 10 - 2.35 = 7.65V
    // AC input: 200mVpp 1kHz Sine via 10uF cap into Base => Collector swings ~200mVpp (gain ~ -Rc/Re = -1)
    const psu = makePsu({
      ch1Volts: 10.0,
      ch1PosHole: 'bb1:top+:1',
      ch1NegHole: 'bb1:top-:1',
    });
    const fg: FunctionGeneratorConfig = {
      ...DEFAULT_FG,
      outputOn: true,
      waveform: 'SINE',
      frequencyHz: 1000,
      amplitudeVpp: 0.4,
      dcOffsetV: 0,
      outHole: 'bb1:A:1',
      gndHole: 'bb1:top-:1',
    };
    const comps: PlacedAnalogComponent[] = [
      { id: 'r1', defId: 'r-10k', pins: [{ board: 1, row: 'top+', col: 10 }, { board: 1, row: 'A', col: 10 }] },
      { id: 'r2', defId: 'r-4k7', pins: [{ board: 1, row: 'B', col: 10 }, { board: 1, row: 'top-', col: 10 }] },
      { id: 'rc', defId: 'r-1k', pins: [{ board: 1, row: 'top+', col: 11 }, { board: 1, row: 'A', col: 11 }] },
      { id: 're', defId: 'r-1k', pins: [{ board: 1, row: 'A', col: 9 }, { board: 1, row: 'top-', col: 9 }] },
      {
        id: 'q1',
        defId: 'q-2n2222',
        pins: [
          { board: 1, row: 'B', col: 9 },  // E
          { board: 1, row: 'C', col: 10 }, // B
          { board: 1, row: 'B', col: 11 }, // C
        ],
      },
      {
        id: 'cin',
        defId: 'c-10u',
        pins: [
          { board: 1, row: 'B', col: 1 },
          { board: 1, row: 'D', col: 10 },
        ],
      },
    ];

    const dcSol = solveDcWasm(comps, [], DEFAULT_FG, psu);
    expect(dcSol).not.toBeNull();
    const vb = dcSol!.getNodeVoltage('bb1:E:10')!;
    const ve = dcSol!.getNodeVoltage('bb1:E:9')!;
    const vc = dcSol!.getNodeVoltage('bb1:E:11')!;
    expect(vb).toBeGreaterThan(2.8);
    expect(vb).toBeLessThan(3.3);
    expect(vb - ve).toBeGreaterThan(0.55);
    expect(vb - ve).toBeLessThan(0.75);
    expect(vc).toBeGreaterThan(7.0);
    expect(vc).toBeLessThan(8.2);

    const scopeRes = solveTransientWasm(
      comps,
      [],
      fg,
      psu,
      {
        running: true,
        timePerDivSec: 200e-6,
        triggerSource: 'CH1',
        triggerLevelV: 0,
        triggerEdge: 'RISING',
        ch1: {
          enabled: true,
          voltsPerDiv: 1,
          offsetDiv: 0,
          coupling: 'AC',
          probeHole: 'bb1:E:11',
          gndHole: 'bb1:top-:1',
        },
        ch2: {
          enabled: true,
          voltsPerDiv: 1,
          offsetDiv: 0,
          coupling: 'AC',
          probeHole: 'bb1:E:1',
          gndHole: 'bb1:top-:1',
        },
      },
      0
    );
    expect(scopeRes).not.toBeNull();
    // Collector AC swing should closely match ~0.35-0.42Vpp (gain ~ -1 with Re=1k, Rc=1k)
    expect(scopeRes!.ch1Trace.vpp).toBeGreaterThan(0.32);
    expect(scopeRes!.ch1Trace.vpp).toBeLessThan(0.45);
  });

  it('models adjustable N1:N2 transformer step-up, step-down, DC isolation, and winding resistance E2E', async () => {
    const wasmBytes = readFileSync(new URL('./analog_solver.wasm', import.meta.url));
    const ready = await initWasmSolverFromBytes(wasmBytes);
    expect(ready).toBe(true);

    const fg: FunctionGeneratorConfig = {
      ...DEFAULT_FG,
      outputOn: true,
      waveform: 'SINE',
      frequencyHz: 1000,
      amplitudeVpp: 4.0,
      dcOffsetV: 5.0, // +5V DC offset should be blocked by transformer
      outHole: 'bb1:A:1',
      gndHole: 'bb1:top-:1',
    };
    const psu = makePsu({ powerOn: false, outputOn: false });
    const makeXfmrComps = (n1: number, n2: number): PlacedAnalogComponent[] => [
      {
        id: 'xf1',
        defId: 'xfmr-adj',
        pins: [
          { board: 1, row: 'B', col: 1 },  // P+
          { board: 1, row: 'top-', col: 2 }, // P-
          { board: 1, row: 'B', col: 10 }, // S+
          { board: 1, row: 'B', col: 11 }, // S-
        ],
        turnsRatio: { n1, n2 },
      },
      {
        id: 'rload',
        defId: 'r-1k',
        pins: [
          { board: 1, row: 'C', col: 10 },
          { board: 1, row: 'C', col: 11 },
        ],
      },
    ];

    // 1. DMM OHM: ~2 Ohm across primary winding, OL between isolated primary & secondary
    const compsStepUp = makeXfmrComps(100, 300);
    const primOhms = evaluateMultimeter('OHM', 'bb1:C:1', 'bb1:top-:5', compsStepUp, []);
    expect(primOhms.numericValue).toBeCloseTo(2.0, 1);
    const isoOhms = evaluateMultimeter('OHM', 'bb1:C:1', 'bb1:D:10', compsStepUp, []);
    expect(isoOhms.display).toBe('OL');

    // 2. Step-Up 1:3 (N1=100, N2=300): 4Vpp AC + 5V DC -> ~12Vpp AC, ~0V DC on secondary
    const scopeUp = solveTransientWasm(
      compsStepUp,
      [],
      fg,
      psu,
      {
        running: true,
        timePerDivSec: 200e-6,
        triggerSource: 'CH1',
        triggerLevelV: 0,
        triggerEdge: 'RISING',
        ch1: {
          enabled: true,
          voltsPerDiv: 2,
          offsetDiv: 0,
          coupling: 'DC',
          probeHole: 'bb1:D:10',
          gndHole: 'bb1:D:11',
        },
        ch2: {
          enabled: true,
          voltsPerDiv: 2,
          offsetDiv: 0,
          coupling: 'DC',
          probeHole: 'bb1:D:1',
          gndHole: 'bb1:top-:1',
        },
      },
      0
    );
    expect(scopeUp).not.toBeNull();
    expect(scopeUp!.ch1Trace.vpp).toBeGreaterThan(11.4);
    expect(scopeUp!.ch1Trace.vpp).toBeLessThan(12.2);
    expect(Math.abs(scopeUp!.ch1Trace.vavg)).toBeLessThan(0.2);

    // 3. Step-Down 4:1 (N1=400, N2=100): 4Vpp -> ~1Vpp on secondary
    const compsStepDown = makeXfmrComps(400, 100);
    const scopeDown = solveTransientWasm(
      compsStepDown,
      [],
      { ...fg, dcOffsetV: 0 },
      psu,
      {
        running: true,
        timePerDivSec: 200e-6,
        triggerSource: 'CH1',
        triggerLevelV: 0,
        triggerEdge: 'RISING',
        ch1: {
          enabled: true,
          voltsPerDiv: 1,
          offsetDiv: 0,
          coupling: 'DC',
          probeHole: 'bb1:D:10',
          gndHole: 'bb1:D:11',
        },
        ch2: {
          enabled: false,
          voltsPerDiv: 1,
          offsetDiv: 0,
          coupling: 'DC',
          probeHole: null,
          gndHole: null,
        },
      },
      0
    );
    expect(scopeDown).not.toBeNull();
    expect(scopeDown!.ch1Trace.vpp).toBeGreaterThan(0.95);
    expect(scopeDown!.ch1Trace.vpp).toBeLessThan(1.05);
  });
});
