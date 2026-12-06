import type { LabPreset } from '../types/trainer';

export const LAB_PRESETS: LabPreset[] = [
  {
    id: 'empty',
    name: 'Empty Bench',
    subtitle: 'Blank breadboard',
    description: 'Start from scratch with a clean breadboard and no wires.',
    ics: [],
    wires: [],
    initialInputs: Array(8).fill(false),
  },
  {
    id: 'and-not',
    name: 'AND & NAND (7408 + 7404)',
    subtitle: 'Basic combinational gates',
    description:
      'S0 and S1 feed a 74LS08 AND gate (L0 = S0·S1), then a 74LS04 Inverter (L1 = (S0·S1)\').',
    ics: [
      { id: 'ic-1', icId: '7408', startCol: 8 },
      { id: 'ic-2', icId: '7404', startCol: 20 },
    ],
    wires: [
      // Power rails from kit
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb:top+:1', color: '#ef4444' },
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb:bot-:1', color: '#1e293b' },
      // 7408 power (Pin 14 VCC at top Col 8, Pin 7 GND at bottom Col 14)
      { id: 'w-1-vcc', from: 'bb:top+:8', to: 'bb:A:8', color: '#ef4444' },
      { id: 'w-1-gnd', from: 'bb:bot-:14', to: 'bb:J:14', color: '#1e293b' },
      // 7404 power
      { id: 'w-2-vcc', from: 'bb:top+:20', to: 'bb:A:20', color: '#ef4444' },
      { id: 'w-2-gnd', from: 'bb:bot-:26', to: 'bb:J:26', color: '#1e293b' },
      // Inputs S0, S1 -> 7408 (1A, 1B on bottom Row G)
      { id: 'w-in0', from: 'kit:in:0', to: 'bb:G:8', color: '#3b82f6' },
      { id: 'w-in1', from: 'kit:in:1', to: 'bb:G:9', color: '#22c55e' },
      // 7408 1Y -> L0 and -> 7404 1A
      { id: 'w-out0', from: 'bb:G:10', to: 'kit:out:0', color: '#eab308' },
      { id: 'w-link', from: 'bb:H:10', to: 'bb:H:20', color: '#a855f7' },
      // 7404 1Y -> L1
      { id: 'w-out1', from: 'bb:G:21', to: 'kit:out:1', color: '#f97316' },
    ],
    initialInputs: [true, true, false, false, false, false, false, false],
  },
  {
    id: 'half-adder',
    name: 'Half Adder (7486 + 7408)',
    subtitle: 'Sum = A⊕B, Carry = A·B',
    description:
      'Adds S0 (A) and S1 (B). L0 displays Sum (74LS86 XOR) and L1 displays Carry (74LS08 AND).',
    ics: [
      { id: 'ic-xor', icId: '7486', startCol: 10 },
      { id: 'ic-and', icId: '7408', startCol: 22 },
    ],
    wires: [
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb:top+:1', color: '#ef4444' },
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb:bot-:1', color: '#1e293b' },
      // 7486 power
      { id: 'w-1-vcc', from: 'bb:top+:10', to: 'bb:A:10', color: '#ef4444' },
      { id: 'w-1-gnd', from: 'bb:bot-:16', to: 'bb:J:16', color: '#1e293b' },
      // 7408 power
      { id: 'w-2-vcc', from: 'bb:top+:22', to: 'bb:A:22', color: '#ef4444' },
      { id: 'w-2-gnd', from: 'bb:bot-:28', to: 'bb:J:28', color: '#1e293b' },
      // S0 -> 7486 1A & 7408 1A
      { id: 'w-a1', from: 'kit:in:0', to: 'bb:I:10', color: '#3b82f6' },
      { id: 'w-a2', from: 'bb:H:10', to: 'bb:H:22', color: '#3b82f6' },
      // S1 -> 7486 1B & 7408 1B
      { id: 'w-b1', from: 'kit:in:1', to: 'bb:I:11', color: '#22c55e' },
      { id: 'w-b2', from: 'bb:G:11', to: 'bb:G:23', color: '#22c55e' },
      // Outputs
      { id: 'w-sum', from: 'bb:G:12', to: 'kit:out:0', color: '#eab308' },
      { id: 'w-car', from: 'bb:G:24', to: 'kit:out:1', color: '#f97316' },
    ],
    initialInputs: [true, false, false, false, false, false, false, false],
  },
  {
    id: 'sr-latch',
    name: 'SR Latch (7400 NAND)',
    subtitle: 'Cross-coupled bistable latch',
    description:
      'Active-LOW SR Latch: S0 = S\' (Set), S1 = R\' (Reset). Flip S0 to 0 to Set Q (L0), flip S1 to 0 to Reset Q.',
    ics: [{ id: 'ic-nand', icId: '7400', startCol: 14 }],
    wires: [
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb:top+:1', color: '#ef4444' },
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb:bot-:1', color: '#1e293b' },
      { id: 'w-1-vcc', from: 'bb:top+:14', to: 'bb:J:14', color: '#ef4444' },
      { id: 'w-1-gnd', from: 'bb:bot-:20', to: 'bb:A:20', color: '#1e293b' },
      // S' (S0) -> Pin 1 (1A), R' (S1) -> Pin 5 (2B)
      { id: 'w-s', from: 'kit:in:0', to: 'bb:C:14', color: '#3b82f6' },
      { id: 'w-r', from: 'kit:in:1', to: 'bb:C:18', color: '#22c55e' },
      // Cross-coupling: Pin 3 (1Y) -> Pin 4 (2A), Pin 6 (2Y) -> Pin 2 (1B)
      { id: 'w-fb1', from: 'bb:D:16', to: 'bb:D:17', color: '#a855f7' },
      { id: 'w-fb2', from: 'bb:B:19', to: 'bb:B:15', color: '#a855f7' },
      // Outputs Q -> L0, Q' -> L1
      { id: 'w-q', from: 'bb:C:16', to: 'kit:out:0', color: '#eab308' },
      { id: 'w-qn', from: 'bb:C:19', to: 'kit:out:1', color: '#f97316' },
    ],
    initialInputs: [false, true, false, false, false, false, false, false],
  },
  {
    id: 'dff-toggle',
    name: 'D Flip-Flop Toggle (7474)',
    subtitle: 'Divide-by-2 frequency divider',
    description:
      'Q\' (Pin 6) is wired back to D (Pin 2), and CLK OUT drives 1CLK (Pin 3). S0 controls active-LOW Clear (1CLR\'). Toggle CLK or set 1Hz!',
    ics: [{ id: 'ic-dff', icId: '7474', startCol: 14 }],
    wires: [
      { id: 'w-vcc', from: 'kit:vcc:0', to: 'bb:top+:1', color: '#ef4444' },
      { id: 'w-gnd', from: 'kit:gnd:0', to: 'bb:bot-:1', color: '#1e293b' },
      { id: 'w-1-vcc', from: 'bb:top+:14', to: 'bb:A:14', color: '#ef4444' },
      { id: 'w-1-gnd', from: 'bb:bot-:20', to: 'bb:J:20', color: '#1e293b' },
      // S0 -> 1CLR' (Pin 1)
      { id: 'w-clr', from: 'kit:in:0', to: 'bb:G:14', color: '#3b82f6' },
      // CLK -> 1CLK (Pin 3)
      { id: 'w-clk', from: 'kit:clk:0', to: 'bb:G:16', color: '#06b6d4' },
      // Q' (Pin 6) -> D (Pin 2)
      { id: 'w-fb', from: 'bb:G:19', to: 'bb:G:15', color: '#a855f7' },
      // Q (Pin 5) -> L0, Q' (Pin 6) -> L1
      { id: 'w-q', from: 'bb:H:18', to: 'kit:out:0', color: '#eab308' },
      { id: 'w-qn', from: 'bb:H:19', to: 'kit:out:1', color: '#f97316' },
    ],
    initialInputs: [true, false, false, false, false, false, false, false],
  },
];
