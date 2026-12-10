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

export const IC_CATALOG: IcDefinition[] = [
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
];

export const IC_MAP: Record<string, IcDefinition> = Object.fromEntries(
  IC_CATALOG.map((ic) => [ic.id, ic])
);

export const CUSTOM_IC_MAP: Record<string, IcDefinition> = {};

export function getIcDefinition(icId: string): IcDefinition | undefined {
  return IC_MAP[icId] ?? CUSTOM_IC_MAP[icId];
}
