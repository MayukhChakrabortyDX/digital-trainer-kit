import { describe, expect, test } from 'bun:test';
import { LAB_PRESETS } from '../data/presets';
import { runSimulation } from './simulator';

describe('Digital IC Trainer Kit Simulator', () => {
  test('AND & NAND preset computes L0 = S0 & S1 and L1 = !(S0 & S1)', () => {
    const preset = LAB_PRESETS.find((p) => p.id === 'and-not')!;

    const res11 = runSimulation({
      powerOn: true,
      inputSwitches: [true, true, false, false, false, false, false, false],
      clockHigh: false,
      placedIcs: preset.ics,
      wires: preset.wires,
      prevInternalStates: {},
    });
    expect(res11.ledStates[0]).toBe('HIGH');
    expect(res11.ledStates[1]).toBe('LOW');
    expect(res11.warnings).toEqual([]);

    const res10 = runSimulation({
      powerOn: true,
      inputSwitches: [true, false, false, false, false, false, false, false],
      clockHigh: false,
      placedIcs: preset.ics,
      wires: preset.wires,
      prevInternalStates: {},
    });
    expect(res10.ledStates[0]).toBe('LOW');
    expect(res10.ledStates[1]).toBe('HIGH');
  });

  test('Half Adder preset computes Sum (L0) and Carry (L1)', () => {
    const preset = LAB_PRESETS.find((p) => p.id === 'half-adder')!;

    // 1 + 0 = Sum 1, Carry 0
    const r10 = runSimulation({
      powerOn: true,
      inputSwitches: [true, false, false, false, false, false, false, false],
      clockHigh: false,
      placedIcs: preset.ics,
      wires: preset.wires,
      prevInternalStates: {},
    });
    expect(r10.ledStates[0]).toBe('HIGH');
    expect(r10.ledStates[1]).toBe('LOW');

    // 1 + 1 = Sum 0, Carry 1
    const r11 = runSimulation({
      powerOn: true,
      inputSwitches: [true, true, false, false, false, false, false, false],
      clockHigh: false,
      placedIcs: preset.ics,
      wires: preset.wires,
      prevInternalStates: {},
    });
    expect(r11.ledStates[0]).toBe('LOW');
    expect(r11.ledStates[1]).toBe('HIGH');
  });

  test('D Flip-Flop Toggle preset toggles on rising clock edge', () => {
    const preset = LAB_PRESETS.find((p) => p.id === 'dff-toggle')!;

    // Initial CLK = LOW, CLR' (S0) = HIGH
    const t0 = runSimulation({
      powerOn: true,
      inputSwitches: [true, false, false, false, false, false, false, false],
      clockHigh: false,
      placedIcs: preset.ics,
      wires: preset.wires,
      prevInternalStates: {},
    });
    expect(t0.ledStates[0]).toBe('LOW');
    expect(t0.ledStates[1]).toBe('HIGH');

    // Rising edge: CLK = HIGH -> Q toggles to HIGH
    const t1 = runSimulation({
      powerOn: true,
      inputSwitches: [true, false, false, false, false, false, false, false],
      clockHigh: true,
      placedIcs: preset.ics,
      wires: preset.wires,
      prevInternalStates: t0.icInternalStates,
    });
    expect(t1.ledStates[0]).toBe('HIGH');
    expect(t1.ledStates[1]).toBe('LOW');

    // Falling edge: CLK = LOW -> Q holds HIGH
    const t2 = runSimulation({
      powerOn: true,
      inputSwitches: [true, false, false, false, false, false, false, false],
      clockHigh: false,
      placedIcs: preset.ics,
      wires: preset.wires,
      prevInternalStates: t1.icInternalStates,
    });
    expect(t2.ledStates[0]).toBe('HIGH');

    // Next rising edge: CLK = HIGH -> Q toggles back to LOW
    const t3 = runSimulation({
      powerOn: true,
      inputSwitches: [true, false, false, false, false, false, false, false],
      clockHigh: true,
      placedIcs: preset.ics,
      wires: preset.wires,
      prevInternalStates: t2.icInternalStates,
    });
    expect(t3.ledStates[0]).toBe('LOW');
    expect(t3.ledStates[1]).toBe('HIGH');
  });

  test('Short circuit between +5V and GND triggers warning', () => {
    const res = runSimulation({
      powerOn: true,
      inputSwitches: Array(8).fill(false),
      clockHigh: false,
      placedIcs: [],
      wires: [{ id: 'short', from: 'kit:vcc:0', to: 'kit:gnd:0', color: '#ef4444' }],
      prevInternalStates: {},
    });
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  test('Manually placed 7408 on BB-2 works with Pin 1 bottom-left wiring', () => {
    const ics = [{ id: 'ic-bb2', icId: '7408', board: 2 as const, startCol: 6 }];
    const wires = [
      { id: 'w1', from: 'kit:vcc:0', to: 'bb2:D:6', color: '#ef4444' },
      { id: 'w2', from: 'kit:gnd:0', to: 'bb2:J:12', color: '#1e293b' },
      { id: 'w3', from: 'kit:in:0', to: 'bb2:F:6', color: '#3b82f6' },
      { id: 'w4', from: 'kit:in:1', to: 'bb2:F:7', color: '#22c55e' },
      { id: 'w5', from: 'bb2:F:8', to: 'kit:out:2', color: '#eab308' },
    ];
    const inputs = Array(14).fill(false);
    inputs[0] = true;
    inputs[1] = true;

    const res = runSimulation({
      powerOn: true,
      inputSwitches: inputs,
      clockHigh: false,
      placedIcs: ics,
      wires,
      prevInternalStates: {},
    });
    expect(res.icPowerStatus['ic-bb2']?.powered).toBe(true);
    expect(res.ledStates[2]).toBe('HIGH');

    inputs[1] = false;
    const res2 = runSimulation({
      powerOn: true,
      inputSwitches: inputs,
      clockHigh: false,
      placedIcs: ics,
      wires,
      prevInternalStates: {},
    });
    expect(res2.ledStates[2]).toBe('LOW');
  });
});
