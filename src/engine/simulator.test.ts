import { describe, expect, test } from 'bun:test';
import { LAB_PRESETS } from '../data/presets';
import { registerCustomIcs } from './customIc';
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

  test('Convert-to-IC compiles Half Adder into reusable custom IC with custom VCC/GND', () => {
    const ha = LAB_PRESETS.find((p) => p.id === 'half-adder')!;
    registerCustomIcs([
      {
        id: 'custom-ha',
        name: 'HALFADD',
        description: 'Custom Half Adder',
        pinCount: 14,
        vccPin: 14,
        gndPin: 7,
        pinBindings: {
          1: { sourceNodeId: 'kit:in:0', label: 'A', direction: 'INPUT' },
          2: { sourceNodeId: 'kit:in:1', label: 'B', direction: 'INPUT' },
          3: { sourceNodeId: 'kit:out:0', label: 'SUM', direction: 'OUTPUT' },
          4: { sourceNodeId: 'kit:out:1', label: 'CAR', direction: 'OUTPUT' },
        },
        ics: ha.ics,
        wires: ha.wires,
      },
    ]);

    const placed = [{ id: 'my-ha', icId: 'custom-ha', board: 1 as const, startCol: 10 }];
    const wires = [
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb1:E:10', color: '#ef4444' }, // Pin 14
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb1:F:16', color: '#1e293b' }, // Pin 7
      { id: 'w-a', from: 'kit:in:0', to: 'bb1:F:10', color: '#3b82f6' }, // Pin 1
      { id: 'w-b', from: 'kit:in:1', to: 'bb1:F:11', color: '#22c55e' }, // Pin 2
      { id: 'w-s', from: 'bb1:F:12', to: 'kit:out:0', color: '#eab308' }, // Pin 3
      { id: 'w-c', from: 'bb1:F:13', to: 'kit:out:1', color: '#f97316' }, // Pin 4
    ];

    const inputs = Array(14).fill(false);
    inputs[0] = true;
    inputs[1] = true; // 1 + 1 -> SUM=0, CAR=1
    const res = runSimulation({
      powerOn: true,
      inputSwitches: inputs,
      clockHigh: false,
      placedIcs: placed,
      wires,
      prevInternalStates: {},
    });
    expect(res.icPowerStatus['my-ha']?.powered).toBe(true);
    expect(res.ledStates[0]).toBe('LOW');
    expect(res.ledStates[1]).toBe('HIGH');
  });

  test('Multi-unit integration (2x odd I/O gate -> 8-pin DIP) evaluates each unit independently', () => {
    const andNot = LAB_PRESETS.find((p) => p.id === 'and-not')!;
    registerCustomIcs([
      {
        id: 'custom-dual-and',
        name: 'C01-02',
        series: 'C01-XX',
        description: 'Dual AND (2x 3 I/O + 2 PWR = 8 pins)',
        pinCount: 8,
        integration: 2,
        vccPin: 8,
        gndPin: 4,
        pinBindings: {
          1: { sourceNodeId: 'kit:in:0', label: '1A', direction: 'INPUT', unitIndex: 0 },
          2: { sourceNodeId: 'kit:in:1', label: '1B', direction: 'INPUT', unitIndex: 0 },
          3: { sourceNodeId: 'kit:out:0', label: '1Y', direction: 'OUTPUT', unitIndex: 0 },
          5: { sourceNodeId: 'kit:in:0', label: '2A', direction: 'INPUT', unitIndex: 1 },
          6: { sourceNodeId: 'kit:in:1', label: '2B', direction: 'INPUT', unitIndex: 1 },
          7: { sourceNodeId: 'kit:out:0', label: '2Y', direction: 'OUTPUT', unitIndex: 1 },
        },
        ics: andNot.ics,
        wires: andNot.wires,
      },
    ]);

    const placed = [{ id: 'dual', icId: 'custom-dual-and', board: 1 as const, startCol: 10 }];
    // Unit 1: 1 & 1 -> 1 (L0); Unit 2: 1 & 0 -> 0 (L1)
    const wires = [
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb1:E:10', color: '#ef4444' }, // Pin 8
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb1:F:13', color: '#1e293b' }, // Pin 4
      { id: 'w-1a', from: 'kit:in:0', to: 'bb1:F:10', color: '#3b82f6' }, // Pin 1 = 1
      { id: 'w-1b', from: 'kit:in:1', to: 'bb1:F:11', color: '#3b82f6' }, // Pin 2 = 1
      { id: 'w-1y', from: 'bb1:F:12', to: 'kit:out:0', color: '#eab308' }, // Pin 3 -> L0
      { id: 'w-2a', from: 'kit:in:0', to: 'bb1:E:13', color: '#22c55e' }, // Pin 5 = 1
      { id: 'w-2b', from: 'kit:in:2', to: 'bb1:E:12', color: '#22c55e' }, // Pin 6 = 0
      { id: 'w-2y', from: 'bb1:E:11', to: 'kit:out:1', color: '#f97316' }, // Pin 7 -> L1
    ];

    const inputs = Array(14).fill(false);
    inputs[0] = true;
    inputs[1] = true;
    inputs[2] = false;

    const res = runSimulation({
      powerOn: true,
      inputSwitches: inputs,
      clockHigh: false,
      placedIcs: placed,
      wires,
      prevInternalStates: {},
    });
    expect(res.icPowerStatus['dual']?.powered).toBe(true);
    expect(res.ledStates[0]).toBe('HIGH');
    expect(res.ledStates[1]).toBe('LOW');
  });
});
