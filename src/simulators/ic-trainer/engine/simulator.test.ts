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

  test('74LS11 3-input AND gate evaluates all 3 inputs on Gate 2 (Pins 3,4,5 -> 6)', () => {
    const placed = [{ id: 'and3', icId: '7411', board: 1 as const, startCol: 5 }];
    const wires = [
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb1:E:5', color: '#ef4444' }, // Pin 14
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb1:F:11', color: '#1e293b' }, // Pin 7
      { id: 'w-a', from: 'kit:in:0', to: 'bb1:F:7', color: '#3b82f6' }, // Pin 3
      { id: 'w-b', from: 'kit:in:1', to: 'bb1:F:8', color: '#3b82f6' }, // Pin 4
      { id: 'w-c', from: 'kit:in:2', to: 'bb1:F:9', color: '#3b82f6' }, // Pin 5
      { id: 'w-y', from: 'bb1:F:10', to: 'kit:out:0', color: '#eab308' }, // Pin 6 -> L0
    ];

    const inputs = Array(14).fill(false);
    inputs[0] = true;
    inputs[1] = true;
    inputs[2] = false;
    const resLow = runSimulation({ powerOn: true, inputSwitches: inputs, clockHigh: false, placedIcs: placed, wires, prevInternalStates: {} });
    expect(resLow.ledStates[0]).toBe('LOW');

    inputs[2] = true;
    const resHigh = runSimulation({ powerOn: true, inputSwitches: inputs, clockHigh: false, placedIcs: placed, wires, prevInternalStates: {} });
    expect(resHigh.ledStates[0]).toBe('HIGH');
  });

  test('74LS153 Dual 4-to-1 MUX routes selected channel to 1Y', () => {
    const placed = [{ id: 'mux', icId: '74153', board: 1 as const, startCol: 5 }];
    // 16-pin at col 5: Pin 1=F5(1G'), Pin 2=F6(B/S1), Pin 3=F7(1C3), Pin 4=F8(1C2), Pin 5=F9(1C1), Pin 6=F10(1C0), Pin 7=F11(1Y), Pin 8=F12(GND)
    // Top row: Pin 14=E7(A/S0), Pin 16=E5(VCC)
    const wires = [
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb1:E:5', color: '#ef4444' }, // Pin 16
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb1:F:12', color: '#1e293b' }, // Pin 8
      { id: 'w-en', from: 'kit:gnd:1', to: 'bb1:F:5', color: '#1e293b' }, // 1G' = 0
      { id: 'w-s0', from: 'kit:in:0', to: 'bb1:E:7', color: '#3b82f6' }, // S0
      { id: 'w-s1', from: 'kit:in:1', to: 'bb1:F:6', color: '#3b82f6' }, // S1
      { id: 'w-c0', from: 'kit:gnd:1', to: 'bb1:F:10', color: '#1e293b' }, // 1C0 = 0
      { id: 'w-c1', from: 'kit:vcc:1', to: 'bb1:F:9', color: '#ef4444' }, // 1C1 = 1
      { id: 'w-c2', from: 'kit:gnd:1', to: 'bb1:F:8', color: '#1e293b' }, // 1C2 = 0
      { id: 'w-c3', from: 'kit:vcc:1', to: 'bb1:F:7', color: '#ef4444' }, // 1C3 = 1
      { id: 'w-y', from: 'bb1:F:11', to: 'kit:out:0', color: '#eab308' }, // 1Y -> L0
    ];

    const inputs = Array(14).fill(false);
    // S1=0, S0=1 -> selects 1C1 (=1)
    inputs[0] = true;
    inputs[1] = false;
    const res1 = runSimulation({ powerOn: true, inputSwitches: inputs, clockHigh: false, placedIcs: placed, wires, prevInternalStates: {} });
    expect(res1.ledStates[0]).toBe('HIGH');

    // S1=1, S0=0 -> selects 1C2 (=0)
    inputs[0] = false;
    inputs[1] = true;
    const res2 = runSimulation({ powerOn: true, inputSwitches: inputs, clockHigh: false, placedIcs: placed, wires, prevInternalStates: {} });
    expect(res2.ledStates[0]).toBe('LOW');
  });

  test('74LS90 BCD Ripple Counter counts 0->1->2 with QA wired to CKB across ripple stages', () => {
    const placed = [{ id: 'cnt', icId: '7490', board: 1 as const, startCol: 5 }];
    // 14-pin at col 5: Pin 1=F5(CKB), 2=F6(R01), 3=F7(R02), 5=F9(VCC), 6=F10(R91), 7=F11(R92)
    // Top row: Pin 8=E11(QC), 9=E10(QB), 10=E9(GND), 11=E8(QD), 12=E7(QA), 14=E5(CKA)
    const wires = [
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb1:F:9', color: '#ef4444' }, // Pin 5
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb1:E:9', color: '#1e293b' }, // Pin 10
      { id: 'w-r01', from: 'kit:gnd:1', to: 'bb1:F:6', color: '#1e293b' },
      { id: 'w-r02', from: 'kit:gnd:1', to: 'bb1:F:7', color: '#1e293b' },
      { id: 'w-r91', from: 'kit:gnd:1', to: 'bb1:F:10', color: '#1e293b' },
      { id: 'w-r92', from: 'kit:gnd:1', to: 'bb1:F:11', color: '#1e293b' },
      { id: 'w-cka', from: 'kit:clk:0', to: 'bb1:E:5', color: '#3b82f6' }, // Pin 14 = CLK
      { id: 'w-rip', from: 'bb1:E:7', to: 'bb1:F:5', color: '#22c55e' }, // QA (12) -> CKB (1)
      { id: 'w-qa', from: 'bb1:E:7', to: 'kit:out:0', color: '#eab308' },
      { id: 'w-qb', from: 'bb1:E:10', to: 'kit:out:1', color: '#eab308' },
      { id: 'w-qc', from: 'bb1:E:11', to: 'kit:out:2', color: '#eab308' },
      { id: 'w-qd', from: 'bb1:E:8', to: 'kit:out:3', color: '#eab308' },
    ];

    const inputs = Array(14).fill(false);
    let states: Record<string, Record<string, number>> = {};

    const stepClk = (high: boolean) => {
      const r = runSimulation({
        powerOn: true,
        inputSwitches: inputs,
        clockHigh: high,
        placedIcs: placed,
        wires,
        prevInternalStates: states,
        allowSequentialEdge: true,
      });
      states = r.icInternalStates;
      return r;
    };

    // Pulse 1: rising then falling -> QA=1, QB=0 (count=1)
    stepClk(true);
    const c1 = stepClk(false);
    expect(c1.ledStates[0]).toBe('HIGH');
    expect(c1.ledStates[1]).toBe('LOW');

    // Pulse 2: rising then falling -> QA=0, falling QA clocks CKB -> QB=1 (count=2)
    stepClk(true);
    const c2 = stepClk(false);
    expect(c2.ledStates[0]).toBe('LOW');
    expect(c2.ledStates[1]).toBe('HIGH');
  });
});
