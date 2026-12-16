import type { IcDefinition, IcPinDef, SignalLevel } from '../types/trainer';

/** In TTL (74LS) logic, an unconnected/floating input floats HIGH (1). */
function ttlBit(level: SignalLevel): 0 | 1 {
  return level === 'LOW' ? 0 : 1;
}

function makeQuad2Input(
  id: string,
  name: string,
  title: string,
  description: string,
  op: (a: 0 | 1, b: 0 | 1) => 0 | 1
): IcDefinition {
  const pins: IcPinDef[] = [
    { pin: 1, name: '1A', direction: 'INPUT', description: 'Gate 1 Input A' },
    { pin: 2, name: '1B', direction: 'INPUT', description: 'Gate 1 Input B' },
    { pin: 3, name: '1Y', direction: 'OUTPUT', description: 'Gate 1 Output' },
    { pin: 4, name: '2A', direction: 'INPUT', description: 'Gate 2 Input A' },
    { pin: 5, name: '2B', direction: 'INPUT', description: 'Gate 2 Input B' },
    { pin: 6, name: '2Y', direction: 'OUTPUT', description: 'Gate 2 Output' },
    { pin: 7, name: 'GND', direction: 'GND', description: 'Ground (0V)' },
    { pin: 8, name: '3Y', direction: 'OUTPUT', description: 'Gate 3 Output' },
    { pin: 9, name: '3A', direction: 'INPUT', description: 'Gate 3 Input A' },
    { pin: 10, name: '3B', direction: 'INPUT', description: 'Gate 3 Input B' },
    { pin: 11, name: '4Y', direction: 'OUTPUT', description: 'Gate 4 Output' },
    { pin: 12, name: '4A', direction: 'INPUT', description: 'Gate 4 Input A' },
    { pin: 13, name: '4B', direction: 'INPUT', description: 'Gate 4 Input B' },
    { pin: 14, name: 'VCC', direction: 'VCC', description: '+5V Supply' },
  ];

  return {
    id,
    name,
    title,
    category: 'Basic Gates',
    pinCount: 14,
    description,
    pins,
    evaluate: ({ readPin }) => ({
      outputs: {
        3: op(ttlBit(readPin(1)), ttlBit(readPin(2))),
        6: op(ttlBit(readPin(4)), ttlBit(readPin(5))),
        8: op(ttlBit(readPin(9)), ttlBit(readPin(10))),
        11: op(ttlBit(readPin(12)), ttlBit(readPin(13))),
      },
    }),
  };
}

function makeTriple3Input(
  id: string,
  name: string,
  title: string,
  description: string,
  op: (a: 0 | 1, b: 0 | 1, c: 0 | 1) => 0 | 1
): IcDefinition {
  const pins: IcPinDef[] = [
    { pin: 1, name: '1A', direction: 'INPUT', description: 'Gate 1 Input A' },
    { pin: 2, name: '1B', direction: 'INPUT', description: 'Gate 1 Input B' },
    { pin: 3, name: '2A', direction: 'INPUT', description: 'Gate 2 Input A' },
    { pin: 4, name: '2B', direction: 'INPUT', description: 'Gate 2 Input B' },
    { pin: 5, name: '2C', direction: 'INPUT', description: 'Gate 2 Input C' },
    { pin: 6, name: '2Y', direction: 'OUTPUT', description: 'Gate 2 Output' },
    { pin: 7, name: 'GND', direction: 'GND', description: 'Ground (0V)' },
    { pin: 8, name: '3Y', direction: 'OUTPUT', description: 'Gate 3 Output' },
    { pin: 9, name: '3A', direction: 'INPUT', description: 'Gate 3 Input A' },
    { pin: 10, name: '3B', direction: 'INPUT', description: 'Gate 3 Input B' },
    { pin: 11, name: '3C', direction: 'INPUT', description: 'Gate 3 Input C' },
    { pin: 12, name: '1Y', direction: 'OUTPUT', description: 'Gate 1 Output' },
    { pin: 13, name: '1C', direction: 'INPUT', description: 'Gate 1 Input C' },
    { pin: 14, name: 'VCC', direction: 'VCC', description: '+5V Supply' },
  ];

  return {
    id,
    name,
    title,
    category: 'Basic Gates',
    pinCount: 14,
    description,
    pins,
    evaluate: ({ readPin }) => ({
      outputs: {
        12: op(ttlBit(readPin(1)), ttlBit(readPin(2)), ttlBit(readPin(13))),
        6: op(ttlBit(readPin(3)), ttlBit(readPin(4)), ttlBit(readPin(5))),
        8: op(ttlBit(readPin(9)), ttlBit(readPin(10)), ttlBit(readPin(11))),
      },
    }),
  };
}

function makeDual4Input(
  id: string,
  name: string,
  title: string,
  description: string,
  op: (a: 0 | 1, b: 0 | 1, c: 0 | 1, d: 0 | 1) => 0 | 1
): IcDefinition {
  const pins: IcPinDef[] = [
    { pin: 1, name: '1A', direction: 'INPUT', description: 'Gate 1 Input A' },
    { pin: 2, name: '1B', direction: 'INPUT', description: 'Gate 1 Input B' },
    { pin: 3, name: 'NC', direction: 'NC', description: 'No Connection' },
    { pin: 4, name: '1C', direction: 'INPUT', description: 'Gate 1 Input C' },
    { pin: 5, name: '1D', direction: 'INPUT', description: 'Gate 1 Input D' },
    { pin: 6, name: '1Y', direction: 'OUTPUT', description: 'Gate 1 Output' },
    { pin: 7, name: 'GND', direction: 'GND', description: 'Ground (0V)' },
    { pin: 8, name: '2Y', direction: 'OUTPUT', description: 'Gate 2 Output' },
    { pin: 9, name: '2A', direction: 'INPUT', description: 'Gate 2 Input A' },
    { pin: 10, name: '2B', direction: 'INPUT', description: 'Gate 2 Input B' },
    { pin: 11, name: 'NC', direction: 'NC', description: 'No Connection' },
    { pin: 12, name: '2C', direction: 'INPUT', description: 'Gate 2 Input C' },
    { pin: 13, name: '2D', direction: 'INPUT', description: 'Gate 2 Input D' },
    { pin: 14, name: 'VCC', direction: 'VCC', description: '+5V Supply' },
  ];

  return {
    id,
    name,
    title,
    category: 'Basic Gates',
    pinCount: 14,
    description,
    pins,
    evaluate: ({ readPin }) => ({
      outputs: {
        6: op(ttlBit(readPin(1)), ttlBit(readPin(2)), ttlBit(readPin(4)), ttlBit(readPin(5))),
        8: op(ttlBit(readPin(9)), ttlBit(readPin(10)), ttlBit(readPin(12)), ttlBit(readPin(13))),
      },
    }),
  };
}

const RAW_IC_CATALOG: IcDefinition[] = [
  makeQuad2Input(
    '7400',
    '74LS00',
    'Quad 2-Input NAND Gate',
    'Four independent 2-input NAND gates. Output is LOW only when both inputs are HIGH.',
    (a, b) => (a === 1 && b === 1 ? 0 : 1)
  ),
  {
    id: '7402',
    name: '74LS02',
    title: 'Quad 2-Input NOR Gate',
    category: 'Basic Gates',
    pinCount: 14,
    description:
      'Four independent 2-input NOR gates (note: outputs are on pins 1, 4, 10, 13). Output is HIGH only when both inputs are LOW.',
    pins: [
      { pin: 1, name: '1Y', direction: 'OUTPUT', description: 'Gate 1 Output' },
      { pin: 2, name: '1A', direction: 'INPUT', description: 'Gate 1 Input A' },
      { pin: 3, name: '1B', direction: 'INPUT', description: 'Gate 1 Input B' },
      { pin: 4, name: '2Y', direction: 'OUTPUT', description: 'Gate 2 Output' },
      { pin: 5, name: '2A', direction: 'INPUT', description: 'Gate 2 Input A' },
      { pin: 6, name: '2B', direction: 'INPUT', description: 'Gate 2 Input B' },
      { pin: 7, name: 'GND', direction: 'GND', description: 'Ground (0V)' },
      { pin: 8, name: '3A', direction: 'INPUT', description: 'Gate 3 Input A' },
      { pin: 9, name: '3B', direction: 'INPUT', description: 'Gate 3 Input B' },
      { pin: 10, name: '3Y', direction: 'OUTPUT', description: 'Gate 3 Output' },
      { pin: 11, name: '4A', direction: 'INPUT', description: 'Gate 4 Input A' },
      { pin: 12, name: '4B', direction: 'INPUT', description: 'Gate 4 Input B' },
      { pin: 13, name: '4Y', direction: 'OUTPUT', description: 'Gate 4 Output' },
      { pin: 14, name: 'VCC', direction: 'VCC', description: '+5V Supply' },
    ],
    evaluate: ({ readPin }) => {
      const nor = (a: number, b: number): 0 | 1 => (a === 0 && b === 0 ? 1 : 0);
      return {
        outputs: {
          1: nor(ttlBit(readPin(2)), ttlBit(readPin(3))),
          4: nor(ttlBit(readPin(5)), ttlBit(readPin(6))),
          10: nor(ttlBit(readPin(8)), ttlBit(readPin(9))),
          13: nor(ttlBit(readPin(11)), ttlBit(readPin(12))),
        },
      };
    },
  },
  {
    id: '7404',
    name: '74LS04',
    title: 'Hex Inverter (NOT Gate)',
    category: 'Basic Gates',
    pinCount: 14,
    description: 'Six independent NOT (inverter) gates. Output is the logical complement of the input.',
    pins: [
      { pin: 1, name: '1A', direction: 'INPUT', description: 'Inverter 1 Input' },
      { pin: 2, name: '1Y', direction: 'OUTPUT', description: 'Inverter 1 Output' },
      { pin: 3, name: '2A', direction: 'INPUT', description: 'Inverter 2 Input' },
      { pin: 4, name: '2Y', direction: 'OUTPUT', description: 'Inverter 2 Output' },
      { pin: 5, name: '3A', direction: 'INPUT', description: 'Inverter 3 Input' },
      { pin: 6, name: '3Y', direction: 'OUTPUT', description: 'Inverter 3 Output' },
      { pin: 7, name: 'GND', direction: 'GND', description: 'Ground (0V)' },
      { pin: 8, name: '4Y', direction: 'OUTPUT', description: 'Inverter 4 Output' },
      { pin: 9, name: '4A', direction: 'INPUT', description: 'Inverter 4 Input' },
      { pin: 10, name: '5Y', direction: 'OUTPUT', description: 'Inverter 5 Output' },
      { pin: 11, name: '5A', direction: 'INPUT', description: 'Inverter 5 Input' },
      { pin: 12, name: '6Y', direction: 'OUTPUT', description: 'Inverter 6 Output' },
      { pin: 13, name: '6A', direction: 'INPUT', description: 'Inverter 6 Input' },
      { pin: 14, name: 'VCC', direction: 'VCC', description: '+5V Supply' },
    ],
    evaluate: ({ readPin }) => ({
      outputs: {
        2: ttlBit(readPin(1)) ? 0 : 1,
        4: ttlBit(readPin(3)) ? 0 : 1,
        6: ttlBit(readPin(5)) ? 0 : 1,
        8: ttlBit(readPin(9)) ? 0 : 1,
        10: ttlBit(readPin(11)) ? 0 : 1,
        12: ttlBit(readPin(13)) ? 0 : 1,
      },
    }),
  },
  makeQuad2Input(
    '7408',
    '74LS08',
    'Quad 2-Input AND Gate',
    'Four independent 2-input AND gates. Output is HIGH only when both inputs are HIGH.',
    (a, b) => (a === 1 && b === 1 ? 1 : 0)
  ),
  makeQuad2Input(
    '7432',
    '74LS32',
    'Quad 2-Input OR Gate',
    'Four independent 2-input OR gates. Output is HIGH when at least one input is HIGH.',
    (a, b) => (a === 1 || b === 1 ? 1 : 0)
  ),
  makeQuad2Input(
    '7486',
    '74LS86',
    'Quad 2-Input XOR Gate',
    'Four independent 2-input Exclusive-OR gates. Output is HIGH when inputs differ.',
    (a, b) => (a !== b ? 1 : 0)
  ),
  {
    id: '7474',
    name: '74LS74',
    title: 'Dual D Flip-Flop w/ Preset & Clear',
    category: 'Flip-Flops',
    pinCount: 14,
    description:
      'Two positive-edge-triggered D flip-flops with active-low Preset (PRE\') and Clear (CLR\'). Leave PRE\'/CLR\' unconnected (HIGH) for normal clocked operation.',
    pins: [
      { pin: 1, name: "1CLR'", direction: 'INPUT', description: 'FF1 Async Clear (Active LOW)' },
      { pin: 2, name: '1D', direction: 'INPUT', description: 'FF1 Data Input' },
      { pin: 3, name: '1CLK', direction: 'INPUT', description: 'FF1 Clock (Rising Edge)' },
      { pin: 4, name: "1PRE'", direction: 'INPUT', description: 'FF1 Async Preset (Active LOW)' },
      { pin: 5, name: '1Q', direction: 'OUTPUT', description: 'FF1 Output Q' },
      { pin: 6, name: "1Q'", direction: 'OUTPUT', description: 'FF1 Complement Output Q\'' },
      { pin: 7, name: 'GND', direction: 'GND', description: 'Ground (0V)' },
      { pin: 8, name: "2Q'", direction: 'OUTPUT', description: 'FF2 Complement Output Q\'' },
      { pin: 9, name: '2Q', direction: 'OUTPUT', description: 'FF2 Output Q' },
      { pin: 10, name: "2PRE'", direction: 'INPUT', description: 'FF2 Async Preset (Active LOW)' },
      { pin: 11, name: '2CLK', direction: 'INPUT', description: 'FF2 Clock (Rising Edge)' },
      { pin: 12, name: '2D', direction: 'INPUT', description: 'FF2 Data Input' },
      { pin: 13, name: "2CLR'", direction: 'INPUT', description: 'FF2 Async Clear (Active LOW)' },
      { pin: 14, name: 'VCC', direction: 'VCC', description: '+5V Supply' },
    ],
    evaluate: ({ readPin, prevState, allowEdge = true }) => {
      const stepFF = (
        key: string,
        clrPin: number,
        dPin: number,
        clkPin: number,
        prePin: number
      ): { q: 0 | 1; qn: 0 | 1; clk: number } => {
        const clrN = ttlBit(readPin(clrPin));
        const preN = ttlBit(readPin(prePin));
        const d = ttlBit(readPin(dPin));
        const clk = ttlBit(readPin(clkPin));
        const prevClk = prevState[`${key}_clk`] ?? 0;
        let q: 0 | 1 = (prevState[`${key}_q`] ?? 0) ? 1 : 0;
        let qn: 0 | 1 = q ? 0 : 1;

        if (preN === 0 && clrN === 0) {
          // Both active low -> both Q and Q' HIGH in 7474
          q = 1;
          qn = 1;
        } else if (preN === 0) {
          q = 1;
          qn = 0;
        } else if (clrN === 0) {
          q = 0;
          qn = 1;
        } else if (allowEdge && prevClk === 0 && clk === 1) {
          // Positive edge
          q = d;
          qn = d ? 0 : 1;
        }
        return { q, qn, clk: allowEdge ? clk : prevClk };
      };

      const ff1 = stepFF('ff1', 1, 2, 3, 4);
      const ff2 = stepFF('ff2', 13, 12, 11, 10);

      return {
        outputs: {
          5: ff1.q,
          6: ff1.qn,
          9: ff2.q,
          8: ff2.qn,
        },
        nextState: {
          ff1_q: ff1.q,
          ff1_clk: ff1.clk,
          ff2_q: ff2.q,
          ff2_clk: ff2.clk,
        },
      };
    },
  },
  {
    id: '7476',
    name: '74LS76',
    title: 'Dual JK Flip-Flop w/ Preset & Clear',
    category: 'Flip-Flops',
    pinCount: 16,
    description:
      'Two negative-edge-triggered JK flip-flops. Note non-standard power pins: VCC is Pin 5 and GND is Pin 13!',
    pins: [
      { pin: 1, name: '1CLK', direction: 'INPUT', description: 'FF1 Clock (Falling Edge)' },
      { pin: 2, name: "1PRE'", direction: 'INPUT', description: 'FF1 Async Preset (Active LOW)' },
      { pin: 3, name: "1CLR'", direction: 'INPUT', description: 'FF1 Async Clear (Active LOW)' },
      { pin: 4, name: '1J', direction: 'INPUT', description: 'FF1 J Input' },
      { pin: 5, name: 'VCC', direction: 'VCC', description: '+5V Supply (Pin 5!)' },
      { pin: 6, name: '2CLK', direction: 'INPUT', description: 'FF2 Clock (Falling Edge)' },
      { pin: 7, name: "2PRE'", direction: 'INPUT', description: 'FF2 Async Preset (Active LOW)' },
      { pin: 8, name: "2CLR'", direction: 'INPUT', description: 'FF2 Async Clear (Active LOW)' },
      { pin: 9, name: '2J', direction: 'INPUT', description: 'FF2 J Input' },
      { pin: 10, name: "2Q'", direction: 'OUTPUT', description: 'FF2 Complement Output Q\'' },
      { pin: 11, name: '2Q', direction: 'OUTPUT', description: 'FF2 Output Q' },
      { pin: 12, name: '2K', direction: 'INPUT', description: 'FF2 K Input' },
      { pin: 13, name: 'GND', direction: 'GND', description: 'Ground (Pin 13!)' },
      { pin: 14, name: "1Q'", direction: 'OUTPUT', description: 'FF1 Complement Output Q\'' },
      { pin: 15, name: '1Q', direction: 'OUTPUT', description: 'FF1 Output Q' },
      { pin: 16, name: '1K', direction: 'INPUT', description: 'FF1 K Input' },
    ],
    evaluate: ({ readPin, prevState, allowEdge = true }) => {
      const stepJK = (
        key: string,
        clkPin: number,
        prePin: number,
        clrPin: number,
        jPin: number,
        kPin: number
      ) => {
        const clk = ttlBit(readPin(clkPin));
        const preN = ttlBit(readPin(prePin));
        const clrN = ttlBit(readPin(clrPin));
        const j = ttlBit(readPin(jPin));
        const k = ttlBit(readPin(kPin));
        const prevClk = prevState[`${key}_clk`] ?? 1;
        let q: 0 | 1 = (prevState[`${key}_q`] ?? 0) ? 1 : 0;
        let qn: 0 | 1 = q ? 0 : 1;

        if (preN === 0 && clrN === 0) {
          q = 1;
          qn = 1;
        } else if (preN === 0) {
          q = 1;
          qn = 0;
        } else if (clrN === 0) {
          q = 0;
          qn = 1;
        } else if (allowEdge && prevClk === 1 && clk === 0) {
          // Negative edge triggered (74LS76)
          if (j === 1 && k === 0) q = 1;
          else if (j === 0 && k === 1) q = 0;
          else if (j === 1 && k === 1) q = q ? 0 : 1;
          qn = q ? 0 : 1;
        }
        return { q, qn, clk: allowEdge ? clk : prevClk };
      };

      const ff1 = stepJK('ff1', 1, 2, 3, 4, 16);
      const ff2 = stepJK('ff2', 6, 7, 8, 9, 12);

      return {
        outputs: {
          15: ff1.q,
          14: ff1.qn,
          11: ff2.q,
          10: ff2.qn,
        },
        nextState: {
          ff1_q: ff1.q,
          ff1_clk: ff1.clk,
          ff2_q: ff2.q,
          ff2_clk: ff2.clk,
        },
      };
    },
  },
  {
    id: '7483',
    name: '74LS83',
    title: '4-Bit Binary Full Adder',
    category: 'Arithmetic',
    pinCount: 16,
    description:
      'Adds two 4-bit binary numbers (A4..A1 + B4..B1 + C0) producing 4-bit Sum (S4..S1) and Carry Out (C4). Note: VCC is Pin 5, GND is Pin 12.',
    pins: [
      { pin: 1, name: 'A4', direction: 'INPUT' },
      { pin: 2, name: 'S3', direction: 'OUTPUT' },
      { pin: 3, name: 'A3', direction: 'INPUT' },
      { pin: 4, name: 'B3', direction: 'INPUT' },
      { pin: 5, name: 'VCC', direction: 'VCC', description: '+5V Supply (Pin 5!)' },
      { pin: 6, name: 'S2', direction: 'OUTPUT' },
      { pin: 7, name: 'B2', direction: 'INPUT' },
      { pin: 8, name: 'A2', direction: 'INPUT' },
      { pin: 9, name: 'S1', direction: 'OUTPUT' },
      { pin: 10, name: 'A1', direction: 'INPUT' },
      { pin: 11, name: 'B1', direction: 'INPUT' },
      { pin: 12, name: 'GND', direction: 'GND', description: 'Ground (Pin 12!)' },
      { pin: 13, name: 'C0', direction: 'INPUT', description: 'Carry In' },
      { pin: 14, name: 'C4', direction: 'OUTPUT', description: 'Carry Out' },
      { pin: 15, name: 'S4', direction: 'OUTPUT' },
      { pin: 16, name: 'B4', direction: 'INPUT' },
    ],
    evaluate: ({ readPin }) => {
      const a =
        (ttlBit(readPin(10)) << 0) |
        (ttlBit(readPin(8)) << 1) |
        (ttlBit(readPin(3)) << 2) |
        (ttlBit(readPin(1)) << 3);
      const b =
        (ttlBit(readPin(11)) << 0) |
        (ttlBit(readPin(7)) << 1) |
        (ttlBit(readPin(4)) << 2) |
        (ttlBit(readPin(16)) << 3);
      const cin = ttlBit(readPin(13));
      const sum = a + b + cin;
      return {
        outputs: {
          9: ((sum >> 0) & 1) as 0 | 1,
          6: ((sum >> 1) & 1) as 0 | 1,
          2: ((sum >> 2) & 1) as 0 | 1,
          15: ((sum >> 3) & 1) as 0 | 1,
          14: ((sum >> 4) & 1) as 0 | 1,
        },
      };
    },
  },
  {
    id: '74138',
    name: '74LS138',
    title: '3-to-8 Line Decoder',
    category: 'Combinational',
    pinCount: 16,
    description:
      'Decodes 3-bit binary address (C, B, A) into 8 active-LOW outputs (Y0\'..Y7\') when enabled (G1=HIGH, G2A\'=LOW, G2B\'=LOW).',
    pins: [
      { pin: 1, name: 'A', direction: 'INPUT', description: 'Select A0 (LSB)' },
      { pin: 2, name: 'B', direction: 'INPUT', description: 'Select A1' },
      { pin: 3, name: 'C', direction: 'INPUT', description: 'Select A2 (MSB)' },
      { pin: 4, name: "G2A'", direction: 'INPUT', description: 'Enable (Active LOW)' },
      { pin: 5, name: "G2B'", direction: 'INPUT', description: 'Enable (Active LOW)' },
      { pin: 6, name: 'G1', direction: 'INPUT', description: 'Enable (Active HIGH)' },
      { pin: 7, name: "Y7'", direction: 'OUTPUT' },
      { pin: 8, name: 'GND', direction: 'GND' },
      { pin: 9, name: "Y6'", direction: 'OUTPUT' },
      { pin: 10, name: "Y5'", direction: 'OUTPUT' },
      { pin: 11, name: "Y4'", direction: 'OUTPUT' },
      { pin: 12, name: "Y3'", direction: 'OUTPUT' },
      { pin: 13, name: "Y2'", direction: 'OUTPUT' },
      { pin: 14, name: "Y1'", direction: 'OUTPUT' },
      { pin: 15, name: "Y0'", direction: 'OUTPUT' },
      { pin: 16, name: 'VCC', direction: 'VCC' },
    ],
    evaluate: ({ readPin }) => {
      const enabled =
        ttlBit(readPin(6)) === 1 &&
        ttlBit(readPin(4)) === 0 &&
        ttlBit(readPin(5)) === 0;
      const addr =
        (ttlBit(readPin(1)) << 0) |
        (ttlBit(readPin(2)) << 1) |
        (ttlBit(readPin(3)) << 2);
      const yPins = [15, 14, 13, 12, 11, 10, 9, 7];
      const outputs: Record<number, 0 | 1> = {};
      yPins.forEach((pin, idx) => {
        outputs[pin] = enabled && idx === addr ? 0 : 1;
      });
      return { outputs };
    },
  },
  {
    id: '74151',
    name: '74LS151',
    title: '8-to-1 Multiplexer',
    category: 'Combinational',
    pinCount: 16,
    description:
      'Selects 1 of 8 data inputs (D0..D7) via 3-bit select (C, B, A) when Strobe G\' is LOW. Provides true (Y) and inverted (W) outputs.',
    pins: [
      { pin: 1, name: 'D3', direction: 'INPUT' },
      { pin: 2, name: 'D2', direction: 'INPUT' },
      { pin: 3, name: 'D1', direction: 'INPUT' },
      { pin: 4, name: 'D0', direction: 'INPUT' },
      { pin: 5, name: 'Y', direction: 'OUTPUT', description: 'Mux Output' },
      { pin: 6, name: 'W', direction: 'OUTPUT', description: 'Inverted Output' },
      { pin: 7, name: "G'", direction: 'INPUT', description: 'Strobe (Active LOW)' },
      { pin: 8, name: 'GND', direction: 'GND' },
      { pin: 9, name: 'C', direction: 'INPUT', description: 'Select S2 (MSB)' },
      { pin: 10, name: 'B', direction: 'INPUT', description: 'Select S1' },
      { pin: 11, name: 'A', direction: 'INPUT', description: 'Select S0 (LSB)' },
      { pin: 12, name: 'D7', direction: 'INPUT' },
      { pin: 13, name: 'D6', direction: 'INPUT' },
      { pin: 14, name: 'D5', direction: 'INPUT' },
      { pin: 15, name: 'D4', direction: 'INPUT' },
      { pin: 16, name: 'VCC', direction: 'VCC' },
    ],
    evaluate: ({ readPin }) => {
      const strobeN = ttlBit(readPin(7));
      if (strobeN === 1) {
        return { outputs: { 5: 0, 6: 1 } };
      }
      const sel =
        (ttlBit(readPin(11)) << 0) |
        (ttlBit(readPin(10)) << 1) |
        (ttlBit(readPin(9)) << 2);
      const dataPins = [4, 3, 2, 1, 15, 14, 13, 12];
      const y = ttlBit(readPin(dataPins[sel]));
      return {
        outputs: {
          5: y,
          6: y ? 0 : 1,
        },
      };
    },
  },
  makeTriple3Input(
    '7410',
    '74LS10',
    'Triple 3-Input NAND Gate',
    'Three independent 3-input NAND gates. Output is LOW only when all 3 inputs are HIGH.',
    (a, b, c) => (a === 1 && b === 1 && c === 1 ? 0 : 1)
  ),
  makeTriple3Input(
    '7411',
    '74LS11',
    'Triple 3-Input AND Gate',
    'Three independent 3-input AND gates. Output is HIGH only when all 3 inputs are HIGH.',
    (a, b, c) => (a === 1 && b === 1 && c === 1 ? 1 : 0)
  ),
  makeTriple3Input(
    '7427',
    '74LS27',
    'Triple 3-Input NOR Gate',
    'Three independent 3-input NOR gates. Output is HIGH only when all 3 inputs are LOW.',
    (a, b, c) => (a === 0 && b === 0 && c === 0 ? 1 : 0)
  ),
  makeDual4Input(
    '7420',
    '74LS20',
    'Dual 4-Input NAND Gate',
    'Two independent 4-input NAND gates. Output is LOW only when all 4 inputs are HIGH.',
    (a, b, c, d) => (a === 1 && b === 1 && c === 1 && d === 1 ? 0 : 1)
  ),
  makeDual4Input(
    '7421',
    '74LS21',
    'Dual 4-Input AND Gate',
    'Two independent 4-input AND gates. Output is HIGH only when all 4 inputs are HIGH.',
    (a, b, c, d) => (a === 1 && b === 1 && c === 1 && d === 1 ? 1 : 0)
  ),
  {
    id: '74153',
    name: '74LS153',
    title: 'Dual 4-to-1 Multiplexer',
    category: 'Combinational',
    pinCount: 16,
    description:
      'Two 4-to-1 multiplexers sharing select lines S1 (B, Pin 2) and S0 (A, Pin 14), with independent active-LOW enables 1G\' and 2G\'.',
    pins: [
      { pin: 1, name: "1G'", direction: 'INPUT', description: 'Mux 1 Strobe (Active LOW)' },
      { pin: 2, name: 'B', direction: 'INPUT', description: 'Select S1 (MSB)' },
      { pin: 3, name: '1C3', direction: 'INPUT' },
      { pin: 4, name: '1C2', direction: 'INPUT' },
      { pin: 5, name: '1C1', direction: 'INPUT' },
      { pin: 6, name: '1C0', direction: 'INPUT' },
      { pin: 7, name: '1Y', direction: 'OUTPUT', description: 'Mux 1 Output' },
      { pin: 8, name: 'GND', direction: 'GND' },
      { pin: 9, name: '2Y', direction: 'OUTPUT', description: 'Mux 2 Output' },
      { pin: 10, name: '2C0', direction: 'INPUT' },
      { pin: 11, name: '2C1', direction: 'INPUT' },
      { pin: 12, name: '2C2', direction: 'INPUT' },
      { pin: 13, name: '2C3', direction: 'INPUT' },
      { pin: 14, name: 'A', direction: 'INPUT', description: 'Select S0 (LSB)' },
      { pin: 15, name: "2G'", direction: 'INPUT', description: 'Mux 2 Strobe (Active LOW)' },
      { pin: 16, name: 'VCC', direction: 'VCC' },
    ],
    evaluate: ({ readPin }) => {
      const sel = (ttlBit(readPin(14)) << 0) | (ttlBit(readPin(2)) << 1);
      const m1Pins = [6, 5, 4, 3];
      const m2Pins = [10, 11, 12, 13];
      const y1: 0 | 1 = ttlBit(readPin(1)) === 1 ? 0 : ttlBit(readPin(m1Pins[sel]));
      const y2: 0 | 1 = ttlBit(readPin(15)) === 1 ? 0 : ttlBit(readPin(m2Pins[sel]));
      return { outputs: { 7: y1, 9: y2 } };
    },
  },
  {
    id: '74157',
    name: '74LS157',
    title: 'Quad 2-to-1 Multiplexer',
    category: 'Combinational',
    pinCount: 16,
    description:
      'Four 2-input multiplexers with shared Select (SEL=0 picks A, SEL=1 picks B) and active-LOW Strobe G\'.',
    pins: [
      { pin: 1, name: 'SEL', direction: 'INPUT', description: "A'/B Select (0=A, 1=B)" },
      { pin: 2, name: '1A', direction: 'INPUT' },
      { pin: 3, name: '1B', direction: 'INPUT' },
      { pin: 4, name: '1Y', direction: 'OUTPUT' },
      { pin: 5, name: '2A', direction: 'INPUT' },
      { pin: 6, name: '2B', direction: 'INPUT' },
      { pin: 7, name: '2Y', direction: 'OUTPUT' },
      { pin: 8, name: 'GND', direction: 'GND' },
      { pin: 9, name: '3Y', direction: 'OUTPUT' },
      { pin: 10, name: '3B', direction: 'INPUT' },
      { pin: 11, name: '3A', direction: 'INPUT' },
      { pin: 12, name: '4Y', direction: 'OUTPUT' },
      { pin: 13, name: '4B', direction: 'INPUT' },
      { pin: 14, name: '4A', direction: 'INPUT' },
      { pin: 15, name: "G'", direction: 'INPUT', description: 'Strobe (Active LOW)' },
      { pin: 16, name: 'VCC', direction: 'VCC' },
    ],
    evaluate: ({ readPin }) => {
      if (ttlBit(readPin(15)) === 1) {
        return { outputs: { 4: 0, 7: 0, 9: 0, 12: 0 } };
      }
      const selB = ttlBit(readPin(1)) === 1;
      return {
        outputs: {
          4: ttlBit(readPin(selB ? 3 : 2)),
          7: ttlBit(readPin(selB ? 6 : 5)),
          9: ttlBit(readPin(selB ? 10 : 11)),
          12: ttlBit(readPin(selB ? 13 : 14)),
        },
      };
    },
  },
  {
    id: '74139',
    name: '74LS139',
    title: 'Dual 2-to-4 Line Decoder',
    category: 'Combinational',
    pinCount: 16,
    description:
      'Two independent 2-to-4 decoders with active-LOW enables (1G\', 2G\') and active-LOW outputs (Y0\'..Y3\').',
    pins: [
      { pin: 1, name: "1G'", direction: 'INPUT', description: 'Decoder 1 Enable (Active LOW)' },
      { pin: 2, name: '1A', direction: 'INPUT', description: 'Decoder 1 Select A0' },
      { pin: 3, name: '1B', direction: 'INPUT', description: 'Decoder 1 Select A1' },
      { pin: 4, name: "1Y0'", direction: 'OUTPUT' },
      { pin: 5, name: "1Y1'", direction: 'OUTPUT' },
      { pin: 6, name: "1Y2'", direction: 'OUTPUT' },
      { pin: 7, name: "1Y3'", direction: 'OUTPUT' },
      { pin: 8, name: 'GND', direction: 'GND' },
      { pin: 9, name: "2Y3'", direction: 'OUTPUT' },
      { pin: 10, name: "2Y2'", direction: 'OUTPUT' },
      { pin: 11, name: "2Y1'", direction: 'OUTPUT' },
      { pin: 12, name: "2Y0'", direction: 'OUTPUT' },
      { pin: 13, name: '2B', direction: 'INPUT', description: 'Decoder 2 Select A1' },
      { pin: 14, name: '2A', direction: 'INPUT', description: 'Decoder 2 Select A0' },
      { pin: 15, name: "2G'", direction: 'INPUT', description: 'Decoder 2 Enable (Active LOW)' },
      { pin: 16, name: 'VCC', direction: 'VCC' },
    ],
    evaluate: ({ readPin }) => {
      const en1 = ttlBit(readPin(1)) === 0;
      const a1 = (ttlBit(readPin(2)) << 0) | (ttlBit(readPin(3)) << 1);
      const en2 = ttlBit(readPin(15)) === 0;
      const a2 = (ttlBit(readPin(14)) << 0) | (ttlBit(readPin(13)) << 1);
      return {
        outputs: {
          4: en1 && a1 === 0 ? 0 : 1,
          5: en1 && a1 === 1 ? 0 : 1,
          6: en1 && a1 === 2 ? 0 : 1,
          7: en1 && a1 === 3 ? 0 : 1,
          12: en2 && a2 === 0 ? 0 : 1,
          11: en2 && a2 === 1 ? 0 : 1,
          10: en2 && a2 === 2 ? 0 : 1,
          9: en2 && a2 === 3 ? 0 : 1,
        },
      };
    },
  },
  {
    id: '7485',
    name: '74LS85',
    title: '4-Bit Magnitude Comparator',
    category: 'Arithmetic',
    pinCount: 16,
    description:
      'Compares two 4-bit words A (A3..A0) and B (B3..B0) with cascading inputs I(A<B), I(A=B), I(A>B).',
    pins: [
      { pin: 1, name: 'B3', direction: 'INPUT' },
      { pin: 2, name: 'I(A<B)', direction: 'INPUT', description: 'Cascade A<B' },
      { pin: 3, name: 'I(A=B)', direction: 'INPUT', description: 'Cascade A=B' },
      { pin: 4, name: 'I(A>B)', direction: 'INPUT', description: 'Cascade A>B' },
      { pin: 5, name: 'O(A>B)', direction: 'OUTPUT', description: 'A > B Output' },
      { pin: 6, name: 'O(A=B)', direction: 'OUTPUT', description: 'A = B Output' },
      { pin: 7, name: 'O(A<B)', direction: 'OUTPUT', description: 'A < B Output' },
      { pin: 8, name: 'GND', direction: 'GND' },
      { pin: 9, name: 'B0', direction: 'INPUT' },
      { pin: 10, name: 'A0', direction: 'INPUT' },
      { pin: 11, name: 'B1', direction: 'INPUT' },
      { pin: 12, name: 'A1', direction: 'INPUT' },
      { pin: 13, name: 'A2', direction: 'INPUT' },
      { pin: 14, name: 'B2', direction: 'INPUT' },
      { pin: 15, name: 'A3', direction: 'INPUT' },
      { pin: 16, name: 'VCC', direction: 'VCC' },
    ],
    evaluate: ({ readPin }) => {
      const a =
        (ttlBit(readPin(10)) << 0) |
        (ttlBit(readPin(12)) << 1) |
        (ttlBit(readPin(13)) << 2) |
        (ttlBit(readPin(15)) << 3);
      const b =
        (ttlBit(readPin(9)) << 0) |
        (ttlBit(readPin(11)) << 1) |
        (ttlBit(readPin(14)) << 2) |
        (ttlBit(readPin(1)) << 3);
      if (a > b) return { outputs: { 5: 1, 6: 0, 7: 0 } };
      if (a < b) return { outputs: { 5: 0, 6: 0, 7: 1 } };
      const iLt = ttlBit(readPin(2));
      const iEq = ttlBit(readPin(3));
      const iGt = ttlBit(readPin(4));
      if (iEq === 1) return { outputs: { 5: 0, 6: 1, 7: 0 } };
      if (iGt === 1 && iLt === 0) return { outputs: { 5: 1, 6: 0, 7: 0 } };
      if (iLt === 1 && iGt === 0) return { outputs: { 5: 0, 6: 0, 7: 1 } };
      if (iGt === 1 && iLt === 1) return { outputs: { 5: 0, 6: 0, 7: 0 } };
      return { outputs: { 5: 1, 6: 0, 7: 1 } };
    },
  },
  {
    id: '7490',
    name: '74LS90',
    title: 'Decade / BCD Ripple Counter',
    category: 'Flip-Flops',
    pinCount: 14,
    description:
      '4-bit BCD decade counter (mod-2 QA + mod-5 QD..QB). Connect QA (Pin 12) to CKB (Pin 1) for 0–9 BCD count. Note: VCC=Pin 5, GND=Pin 10!',
    pins: [
      { pin: 1, name: 'CKB', direction: 'INPUT', description: 'Mod-5 Clock (Falling Edge)' },
      { pin: 2, name: 'R0(1)', direction: 'INPUT', description: 'Reset to 0 (Active HIGH w/ R0(2))' },
      { pin: 3, name: 'R0(2)', direction: 'INPUT', description: 'Reset to 0 (Active HIGH w/ R0(1))' },
      { pin: 4, name: 'NC', direction: 'NC' },
      { pin: 5, name: 'VCC', direction: 'VCC', description: '+5V Supply (Pin 5!)' },
      { pin: 6, name: 'R9(1)', direction: 'INPUT', description: 'Set to 9 (Active HIGH w/ R9(2))' },
      { pin: 7, name: 'R9(2)', direction: 'INPUT', description: 'Set to 9 (Active HIGH w/ R9(1))' },
      { pin: 8, name: 'QC', direction: 'OUTPUT' },
      { pin: 9, name: 'QB', direction: 'OUTPUT' },
      { pin: 10, name: 'GND', direction: 'GND', description: 'Ground (Pin 10!)' },
      { pin: 11, name: 'QD', direction: 'OUTPUT' },
      { pin: 12, name: 'QA', direction: 'OUTPUT' },
      { pin: 13, name: 'NC', direction: 'NC' },
      { pin: 14, name: 'CKA', direction: 'INPUT', description: 'Mod-2 Clock (Falling Edge)' },
    ],
    evaluate: ({ readPin, prevState, allowEdge = true }) => {
      const r0 = ttlBit(readPin(2)) === 1 && ttlBit(readPin(3)) === 1;
      const r9 = ttlBit(readPin(6)) === 1 && ttlBit(readPin(7)) === 1;
      const cka = ttlBit(readPin(14));
      const ckb = ttlBit(readPin(1));
      const prevCka = prevState.cka ?? cka;
      const prevCkb = prevState.ckb ?? ckb;
      let qa = (prevState.qa ?? 0) & 1;
      let mod5 = prevState.mod5 ?? 0;

      if (r9) {
        qa = 1;
        mod5 = 4; // QD=1, QC=0, QB=0 -> 1001 (9)
      } else if (r0) {
        qa = 0;
        mod5 = 0;
      } else if (allowEdge) {
        if (prevCka === 1 && cka === 0) qa = qa ? 0 : 1;
        if (prevCkb === 1 && ckb === 0) mod5 = (mod5 + 1) % 5;
      }

      const qb = ((mod5 >> 0) & 1) as 0 | 1;
      const qc = ((mod5 >> 1) & 1) as 0 | 1;
      const qd = ((mod5 >> 2) & 1) as 0 | 1;
      return {
        outputs: { 12: qa as 0 | 1, 9: qb, 8: qc, 11: qd },
        nextState: {
          qa,
          mod5,
          cka: allowEdge ? cka : prevCka,
          ckb: allowEdge ? ckb : prevCkb,
        },
      };
    },
  },
  {
    id: '7493',
    name: '74LS93',
    title: '4-Bit Binary Ripple Counter',
    category: 'Flip-Flops',
    pinCount: 14,
    description:
      '4-bit binary ripple counter (mod-2 QA + mod-8 QD..QB). Connect QA (Pin 12) to CKB (Pin 1) for 0–15 count. Note: VCC=Pin 5, GND=Pin 10!',
    pins: [
      { pin: 1, name: 'CKB', direction: 'INPUT', description: 'Mod-8 Clock (Falling Edge)' },
      { pin: 2, name: 'R0(1)', direction: 'INPUT', description: 'Reset to 0 (Active HIGH w/ R0(2))' },
      { pin: 3, name: 'R0(2)', direction: 'INPUT', description: 'Reset to 0 (Active HIGH w/ R0(1))' },
      { pin: 4, name: 'NC', direction: 'NC' },
      { pin: 5, name: 'VCC', direction: 'VCC', description: '+5V Supply (Pin 5!)' },
      { pin: 6, name: 'NC', direction: 'NC' },
      { pin: 7, name: 'NC', direction: 'NC' },
      { pin: 8, name: 'QC', direction: 'OUTPUT' },
      { pin: 9, name: 'QB', direction: 'OUTPUT' },
      { pin: 10, name: 'GND', direction: 'GND', description: 'Ground (Pin 10!)' },
      { pin: 11, name: 'QD', direction: 'OUTPUT' },
      { pin: 12, name: 'QA', direction: 'OUTPUT' },
      { pin: 13, name: 'NC', direction: 'NC' },
      { pin: 14, name: 'CKA', direction: 'INPUT', description: 'Mod-2 Clock (Falling Edge)' },
    ],
    evaluate: ({ readPin, prevState, allowEdge = true }) => {
      const r0 = ttlBit(readPin(2)) === 1 && ttlBit(readPin(3)) === 1;
      const cka = ttlBit(readPin(14));
      const ckb = ttlBit(readPin(1));
      const prevCka = prevState.cka ?? cka;
      const prevCkb = prevState.ckb ?? ckb;
      let qa = (prevState.qa ?? 0) & 1;
      let mod8 = prevState.mod8 ?? 0;

      if (r0) {
        qa = 0;
        mod8 = 0;
      } else if (allowEdge) {
        if (prevCka === 1 && cka === 0) qa = qa ? 0 : 1;
        if (prevCkb === 1 && ckb === 0) mod8 = (mod8 + 1) & 7;
      }

      const qb = ((mod8 >> 0) & 1) as 0 | 1;
      const qc = ((mod8 >> 1) & 1) as 0 | 1;
      const qd = ((mod8 >> 2) & 1) as 0 | 1;
      return {
        outputs: { 12: qa as 0 | 1, 9: qb, 8: qc, 11: qd },
        nextState: {
          qa,
          mod8,
          cka: allowEdge ? cka : prevCka,
          ckb: allowEdge ? ckb : prevCkb,
        },
      };
    },
  },
  {
    id: '74164',
    name: '74LS164',
    title: '8-Bit SIPO Shift Register',
    category: 'Flip-Flops',
    pinCount: 14,
    description:
      '8-bit serial-in, parallel-out shift register. Shifts (DSA & DSB) into QA..QH on rising CLK edge; active-LOW CLR\' resets all outputs.',
    pins: [
      { pin: 1, name: 'DSA', direction: 'INPUT', description: 'Serial Data A' },
      { pin: 2, name: 'DSB', direction: 'INPUT', description: 'Serial Data B' },
      { pin: 3, name: 'QA', direction: 'OUTPUT' },
      { pin: 4, name: 'QB', direction: 'OUTPUT' },
      { pin: 5, name: 'QC', direction: 'OUTPUT' },
      { pin: 6, name: 'QD', direction: 'OUTPUT' },
      { pin: 7, name: 'GND', direction: 'GND' },
      { pin: 8, name: 'CLK', direction: 'INPUT', description: 'Clock (Rising Edge)' },
      { pin: 9, name: "CLR'", direction: 'INPUT', description: 'Async Clear (Active LOW)' },
      { pin: 10, name: 'QE', direction: 'OUTPUT' },
      { pin: 11, name: 'QF', direction: 'OUTPUT' },
      { pin: 12, name: 'QG', direction: 'OUTPUT' },
      { pin: 13, name: 'QH', direction: 'OUTPUT' },
      { pin: 14, name: 'VCC', direction: 'VCC' },
    ],
    evaluate: ({ readPin, prevState, allowEdge = true }) => {
      const clrN = ttlBit(readPin(9));
      const clk = ttlBit(readPin(8));
      const prevClk = prevState.clk ?? 0;
      let reg = prevState.reg ?? 0;

      if (clrN === 0) {
        reg = 0;
      } else if (allowEdge && prevClk === 0 && clk === 1) {
        const serIn = ttlBit(readPin(1)) === 1 && ttlBit(readPin(2)) === 1 ? 1 : 0;
        reg = ((reg << 1) | serIn) & 0xff;
      }

      return {
        outputs: {
          3: ((reg >> 0) & 1) as 0 | 1,
          4: ((reg >> 1) & 1) as 0 | 1,
          5: ((reg >> 2) & 1) as 0 | 1,
          6: ((reg >> 3) & 1) as 0 | 1,
          10: ((reg >> 4) & 1) as 0 | 1,
          11: ((reg >> 5) & 1) as 0 | 1,
          12: ((reg >> 6) & 1) as 0 | 1,
          13: ((reg >> 7) & 1) as 0 | 1,
        },
        nextState: {
          reg,
          clk: allowEdge ? clk : prevClk,
        },
      };
    },
  },
];

const CATEGORY_RANK: Record<IcDefinition['category'], number> = {
  'Basic Gates': 0,
  'Flip-Flops': 1,
  Arithmetic: 2,
  Combinational: 3,
};

export const IC_CATALOG: IcDefinition[] = [...RAW_IC_CATALOG].sort((a, b) => {
  const catDiff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
  if (catDiff !== 0) return catDiff;
  return Number(a.id) - Number(b.id);
});

export const IC_MAP: Record<string, IcDefinition> = Object.fromEntries(
  IC_CATALOG.map((ic) => [ic.id, ic])
);

export const CUSTOM_IC_MAP: Record<string, IcDefinition> = {};

export function getIcDefinition(icId: string): IcDefinition | undefined {
  return IC_MAP[icId] ?? CUSTOM_IC_MAP[icId];
}
