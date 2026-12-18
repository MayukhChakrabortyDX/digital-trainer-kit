import { describe, expect, test } from 'bun:test';
import { LAB_PRESETS } from '../data/presets';
import { registerCustomIcs } from './customIc';
import { analyzeDigitalCircuit } from './circuitAnalyzer';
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

  test('analyzeDigitalCircuit extracts gates, Boolean SOP, truth table, and IC pin configs for Half Adder', () => {
    const ha = LAB_PRESETS.find((p) => p.id === 'half-adder')!;
    const report = analyzeDigitalCircuit(ha.ics, ha.wires);
    expect(report.requiredIcs.length).toBe(2);
    expect(report.gates.length).toBe(2);
    expect(report.truthTable.inputLabels).toEqual(['S0', 'S1']);
    expect(report.truthTable.outputLabels).toEqual(['L0', 'L1']);
    expect(report.truthTable.rows.length).toBe(4);
    const sumExpr = report.expressions.find((e) => e.outputLabel === 'L0')!;
    const carryExpr = report.expressions.find((e) => e.outputLabel === 'L1')!;
    expect(sumExpr.symbolicExpr).toContain('⊕');
    expect(sumExpr.simplifiedSop).toContain("S0'·S1");
    expect(sumExpr.simplifiedSop).toContain("S0·S1'");
    expect(sumExpr.sopTerms.length).toBe(2);
    expect(carryExpr.simplifiedSop).toBe('S0·S1');
    expect(report.requiredIcs.map((r) => r.icId).sort()).toEqual(['7408', '7486']);
  });

  test('analyzeDigitalCircuit matches single 7411 IC with 3 inputs and 1 output as a single 3-input AND gate', () => {
    const ics = [{ id: 'u1', icId: '7411', startCol: 1, board: 1 as const }];
    // 7411 (14-pin, col 1..7): VCC=14 (bb1:E:1), GND=7 (bb1:F:7)
    // Gate 2: inputs pins 3,4,5 (bb1:F:3,4,5), output pin 6 (bb1:F:6)
    const wires = [
      { id: 'wv', from: 'kit:vcc:0', to: 'bb1:E:1', color: '#ef4444' },
      { id: 'wg', from: 'kit:gnd:0', to: 'bb1:F:7', color: '#111827' },
      { id: 'w1', from: 'kit:in:0', to: 'bb1:F:3', color: '#3b82f6' },
      { id: 'w2', from: 'kit:in:1', to: 'bb1:F:4', color: '#3b82f6' },
      { id: 'w3', from: 'kit:in:2', to: 'bb1:F:5', color: '#3b82f6' },
      { id: 'wo', from: 'bb1:F:6', to: 'kit:out:0', color: '#f59e0b' },
    ];
    const report = analyzeDigitalCircuit(ics, wires);
    expect(report.gates.length).toBe(1);
    expect(report.gates[0].kind).toBe('AND');
    expect(report.gates[0].inputPins.length).toBe(3);
    expect(report.requiredIcs.map((r) => r.icId)).toEqual(['7411']);
    expect(report.expressions[0].simplifiedSop).toBe('S0·S1·S2');
  });

  test('analyzeDigitalCircuit decomposes a 4:1 MUX (74153) into pure logic gates and 7404/7411/7432 ICs', () => {
    const ics: PlacedIc[] = [{ id: 'mux1', icId: '74153', startCol: 1, board: 1 }];
    // 74153 pins on BB1 col 1..8 (pinCount=16):
    // Pin 16 VCC, Pin 8 GND, Pin 1 (/1G) LOW, Pin 14 (A/S0), Pin 2 (B/S1)
    // Data inputs: Pin 6 (1C0), Pin 5 (1C1), Pin 4 (1C2), Pin 3 (1C3), Output: Pin 7 (1Y)
    // bottom row pins 1..8 -> bb1:F:1..8; top row pins 16..9 -> bb1:E:1..8
    const muxWires: JumperWire[] = [
      { id: 'wv', from: 'kit:vcc:0', to: 'bb1:E:1', color: '#ef4444' }, // Pin 16 VCC
      { id: 'wg', from: 'kit:gnd:0', to: 'bb1:F:8', color: '#111827' }, // Pin 8 GND
      { id: 'wen', from: 'kit:gnd:0', to: 'bb1:F:1', color: '#111827' }, // Pin 1 (/1G = 0)
      { id: 'ws0', from: 'kit:in:0', to: 'bb1:E:3', color: '#3b82f6' }, // Pin 14 (A = S0)
      { id: 'ws1', from: 'kit:in:1', to: 'bb1:F:2', color: '#3b82f6' }, // Pin 2 (B = S1)
      { id: 'wd0', from: 'kit:in:2', to: 'bb1:F:6', color: '#22c55e' }, // Pin 6 (1C0 = S2)
      { id: 'wd1', from: 'kit:in:3', to: 'bb1:F:5', color: '#22c55e' }, // Pin 5 (1C1 = S3)
      { id: 'wd2', from: 'kit:in:4', to: 'bb1:F:4', color: '#22c55e' }, // Pin 4 (1C2 = S4)
      { id: 'wd3', from: 'kit:in:5', to: 'bb1:F:3', color: '#22c55e' }, // Pin 3 (1C3 = S5)
      { id: 'wy', from: 'bb1:F:7', to: 'kit:out:0', color: '#f59e0b' }, // Pin 7 (1Y = L0)
    ];

    const report = analyzeDigitalCircuit(ics, muxWires);
    expect(report.gates.some((g) => g.kind === 'BLOCK')).toBe(false);
    expect(report.gates.some((g) => g.kind === 'NOT')).toBe(true);
    expect(report.gates.some((g) => g.kind === 'AND')).toBe(true);
    expect(report.gates.some((g) => g.kind === 'OR')).toBe(true);
    expect(
      report.gates.filter((g) => g.kind === 'OR').every((g) => g.inputPins.length === 2)
    ).toBe(true);

    const icIds = report.requiredIcs.map((r) => r.icId).sort();
    expect(icIds).toEqual(['7404', '7411', '7432']);

    // 6 inputs (2^6 = 64 states) should compress to 8 don't-care rows for a 4:1 MUX
    expect(report.truthTable.rawRowCount).toBe(64);
    expect(report.truthTable.rows.length).toBe(8);
    expect(report.truthTable.rows.every((r) => r.inputs.includes('X'))).toBe(true);
    expect(report.truthTable.inputGroups).toEqual([['S0', 'S1', 'S2', 'S3', 'S4', 'S5']]);

    // Skipping S2 isolates [A0, A1] and [B0, B1, B2, B3] while keeping all 6 input columns
    const gappedWires = muxWires.map((w) => {
      if (w.from === 'kit:in:2') return { ...w, from: 'kit:in:3' };
      if (w.from === 'kit:in:3') return { ...w, from: 'kit:in:4' };
      if (w.from === 'kit:in:4') return { ...w, from: 'kit:in:5' };
      if (w.from === 'kit:in:5') return { ...w, from: 'kit:in:6' };
      return w;
    });
    const gappedReport = analyzeDigitalCircuit(ics, gappedWires);
    expect(gappedReport.truthTable.inputLabels).toEqual(['A0', 'A1', 'B0', 'B1', 'B2', 'B3']);
    expect(gappedReport.truthTable.inputGroups).toEqual([
      ['A0', 'A1'],
      ['B0', 'B1', 'B2', 'B3'],
    ]);
    expect(gappedReport.truthTable.rows.length).toBe(8);
    // Group 1 (A0, A1) must preserve all 4 unique combinations with zero 'X's
    const g1Combos = new Set(gappedReport.truthTable.rows.map((r) => `${r.inputs[0]}${r.inputs[1]}`));
    expect(Array.from(g1Combos).sort()).toEqual(['00', '01', '10', '11']);
  });

  test('analyzeDigitalCircuit expands custom ICs into their real internal gates (7411, 7432, 7404)', () => {
    // Build a custom IC internally using 7404 (NOT), 7411 (3-in AND), and 7432 (2-in OR)
    const innerIcs: PlacedIc[] = [
      { id: 'i_inv', icId: '7404', startCol: 1, board: 1 },
      { id: 'i_and', icId: '7411', startCol: 10, board: 1 },
      { id: 'i_or', icId: '7432', startCol: 20, board: 1 },
    ];
    // 7404 Gate1: in=1 (bb1:F:1), out=2 (bb1:F:2)
    // 7411 Gate2: in=3,4,5 (bb1:F:12,13,14), out=6 (bb1:F:15)
    // 7432 Gate1: in=1,2 (bb1:F:20,21), out=3 (bb1:F:22)
    const innerWires: JumperWire[] = [
      { id: 'iv', from: 'kit:vcc:0', to: 'bb1:E:1', color: '#ef4444' },
      { id: 'ig', from: 'kit:gnd:0', to: 'bb1:F:7', color: '#111827' },
      { id: 'av', from: 'kit:vcc:0', to: 'bb1:E:10', color: '#ef4444' },
      { id: 'ag', from: 'kit:gnd:0', to: 'bb1:F:16', color: '#111827' },
      { id: 'ov', from: 'kit:vcc:0', to: 'bb1:E:20', color: '#ef4444' },
      { id: 'og', from: 'kit:gnd:0', to: 'bb1:F:26', color: '#111827' },
      { id: 'w1', from: 'kit:in:0', to: 'bb1:F:1', color: '#3b82f6' }, // S0 -> NOT
      { id: 'w2', from: 'bb1:F:2', to: 'bb1:F:12', color: '#3b82f6' }, // !S0 -> 3-in AND
      { id: 'w3', from: 'kit:in:1', to: 'bb1:F:13', color: '#3b82f6' }, // S1 -> 3-in AND
      { id: 'w4', from: 'kit:in:2', to: 'bb1:F:14', color: '#3b82f6' }, // S2 -> 3-in AND
      { id: 'w5', from: 'bb1:F:15', to: 'bb1:F:20', color: '#22c55e' }, // AND -> OR
      { id: 'w6', from: 'kit:in:3', to: 'bb1:F:21', color: '#22c55e' }, // S3 -> OR
      { id: 'w7', from: 'bb1:F:22', to: 'kit:out:0', color: '#f59e0b' }, // OR -> L0
    ];

    const customBp = {
      id: 'C-TEST-01',
      name: 'C-TEST-01',
      description: 'Test 7411+7432+7404',
      pinCount: 8 as const,
      vccPin: 8,
      gndPin: 4,
      ics: innerIcs,
      wires: innerWires,
      pinBindings: {
        1: { label: 'S0', direction: 'INPUT' as const, sourceNodeId: 'kit:in:0' },
        2: { label: 'S1', direction: 'INPUT' as const, sourceNodeId: 'kit:in:1' },
        3: { label: 'S2', direction: 'INPUT' as const, sourceNodeId: 'kit:in:2' },
        5: { label: 'S3', direction: 'INPUT' as const, sourceNodeId: 'kit:in:3' },
        6: { label: 'L0', direction: 'OUTPUT' as const, sourceNodeId: 'kit:out:0' },
      },
      createdAt: '2026-12-18',
    };
    registerCustomIcs([customBp]);

    // Place C-TEST-01 on BB-1 col 1 (8-pin: bottom 1..4 = F1..F4, top 8..5 = E1..E4)
    const outerIcs: PlacedIc[] = [{ id: 'u1', icId: 'C-TEST-01', startCol: 1, board: 1 }];
    const outerWires: JumperWire[] = [
      { id: 'ov', from: 'kit:vcc:0', to: 'bb1:E:1', color: '#ef4444' },
      { id: 'og', from: 'kit:gnd:0', to: 'bb1:F:4', color: '#111827' },
      { id: 'o1', from: 'kit:in:0', to: 'bb1:F:1', color: '#3b82f6' },
      { id: 'o2', from: 'kit:in:1', to: 'bb1:F:2', color: '#3b82f6' },
      { id: 'o3', from: 'kit:in:2', to: 'bb1:F:3', color: '#3b82f6' },
      { id: 'o4', from: 'kit:in:3', to: 'bb1:E:4', color: '#22c55e' },
      { id: 'o5', from: 'bb1:E:3', to: 'kit:out:0', color: '#f59e0b' },
    ];

    const report = analyzeDigitalCircuit(outerIcs, outerWires);
    expect(report.gates.some((g) => g.kind === 'BLOCK')).toBe(false);
    const andGates = report.gates.filter((g) => g.kind === 'AND');
    const orGates = report.gates.filter((g) => g.kind === 'OR');
    const notGates = report.gates.filter((g) => g.kind === 'NOT');
    expect(andGates.length).toBe(1);
    expect(andGates[0].inputPins.length).toBe(3); // exact 3-input AND from 7411
    expect(orGates.length).toBe(1);
    expect(orGates[0].inputPins.length).toBe(2); // exact 2-input OR from 7432
    expect(notGates.length).toBe(1);
    expect(report.requiredIcs.map((r) => r.icId).sort()).toEqual(['7404', '7411', '7432']);
  });

  test('analyzeDigitalCircuit creates direct edges for input-to-output pass-throughs (e.g. L3 = S3)', () => {
    const wires: JumperWire[] = [
      { id: 'w1', from: 'kit:in:3', to: 'kit:out:3', color: '#22c55e' },
    ];
    const report = analyzeDigitalCircuit([], wires);
    expect(report.inputs.length).toBe(1);
    expect(report.outputs.length).toBe(1);
    expect(report.edges).toEqual([
      expect.objectContaining({
        fromId: 'IN:kit:in:3',
        toId: 'OUT:kit:out:3',
      }),
    ]);
  });
});
