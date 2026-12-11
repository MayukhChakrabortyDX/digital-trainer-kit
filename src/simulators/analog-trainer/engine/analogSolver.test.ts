import { describe, expect, it } from 'bun:test';
import type { FunctionGeneratorConfig } from '../components/FunctionGeneratorInstrument';
import type { PowerSupplyConfig } from '../components/PowerSupplyInstrument';
import type { PlacedAnalogComponent } from '../types/analog';
import { evaluateMultimeter, isValidAnalogHole, solveAnalogDcCircuit } from './analogSolver';
import { sampleScopeChannel } from './oscilloscopeEngine';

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
});
