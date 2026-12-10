export type SignalLevel = 'HIGH' | 'LOW' | 'FLOAT' | 'CONFLICT';

export type PinDirection = 'INPUT' | 'OUTPUT' | 'VCC' | 'GND' | 'NC';

export interface IcPinDef {
  pin: number; // 1-indexed DIP pin number
  name: string;
  direction: PinDirection;
  description?: string;
}

export interface IcEvalContext {
  /** Read digital input pin (1-indexed). Floating TTL inputs read as HIGH (1) or can be treated as 1/0; we pass SignalLevel. */
  readPin: (pin: number) => SignalLevel;
  /** Previous internal state for sequential ICs (flip-flops, counters). */
  prevState: Record<string, number>;
  /** Whether clocked edge transitions should be evaluated on this pass (false during combinational settling). */
  allowEdge?: boolean;
}

export interface IcEvalResult {
  /** Output pin values (1-indexed pin -> 0 or 1 or null for Hi-Z). */
  outputs: Record<number, 0 | 1 | null>;
  /** Updated internal state for sequential ICs. */
  nextState?: Record<string, number>;
}

export interface IcDefinition {
  id: string; // e.g., '7400'
  name: string; // e.g., '74LS00'
  title: string; // e.g., 'Quad 2-Input NAND Gate'
  category: 'Basic Gates' | 'Flip-Flops' | 'Combinational' | 'Arithmetic';
  pinCount: number;
  description: string;
  pins: IcPinDef[];
  evaluate: (ctx: IcEvalContext) => IcEvalResult;
}

export interface PlacedIc {
  id: string;
  icId: string;
  /** Which breadboard (1 = Left, 2 = Right). Defaults to 1. */
  board?: 1 | 2;
  /** Leftmost column (1-based) on the breadboard where Pin 1 (bottom-left) sits. */
  startCol: number;
}

export interface JumperWire {
  id: string;
  from: string; // Node ID (e.g., 'kit:in:0' or 'bb:E:12')
  to: string; // Node ID
  color: string;
}

export type ClockMode = 'MANUAL' | '1HZ' | '2HZ' | '5HZ';

export interface SimulationResult {
  /** Signal level at every node ID that has a non-default or queried state. */
  nodeStates: Record<string, SignalLevel>;
  /** Output LED states (0..7). */
  ledStates: SignalLevel[];
  /** Whether each placed IC has valid VCC (+5V) and GND (0V) connections. */
  icPowerStatus: Record<string, { vccOk: boolean; gndOk: boolean; powered: boolean }>;
  /** Pin-by-pin live signal levels for each placed IC. */
  icPinStates: Record<string, Record<number, SignalLevel>>;
  /** Human-readable warnings (e.g., +5V shorted to GND, output conflict). */
  warnings: string[];
  /** Updated sequential state per placed IC. */
  icInternalStates: Record<string, Record<string, number>>;
}

export interface CustomIcPinBinding {
  sourceNodeId: string; // e.g., 'kit:in:0', 'kit:clk:0', 'kit:out:2'
  label: string;
  direction: 'INPUT' | 'OUTPUT';
  unitIndex?: number;
}

export interface CustomIcBlueprint {
  id: string;
  name: string;
  series?: string; // e.g. 'C01-XX'
  description: string;
  pinCount: number;
  integration?: number;
  vccPin: number;
  gndPin: number;
  pinBindings: Record<number, CustomIcPinBinding>;
  ics: PlacedIc[];
  wires: JumperWire[];
}

export interface CustomIcSeriesFile {
  version: 1;
  series: string;
  ics: CustomIcBlueprint[];
}

export interface LabPreset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  ics: PlacedIc[];
  wires: JumperWire[];
  initialInputs?: boolean[];
}
