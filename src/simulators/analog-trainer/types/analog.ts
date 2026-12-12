export type AnalogComponentKind =
  | 'RESISTOR'
  | 'CAPACITOR'
  | 'DIODE'
  | 'TRANSISTOR'
  | 'BATTERY'
  | 'LED'
  | 'TRANSFORMER';

export type AnalogRow =
  | 'top+'
  | 'top-'
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'bot+'
  | 'bot-';

export interface AnalogPinPos {
  board: 1 | 2;
  row: AnalogRow;
  col: number;
}

export interface AnalogComponentDef {
  id: string;
  name: string;
  shortLabel: string;
  subLabel: string;
  kind: AnalogComponentKind;
  /** Number of pins: 2 for passive/diode/battery/LED, 3 for BJT transistor, 4 for transformer. */
  pinCount: 2 | 3 | 4;
  /** Default column spacing between first and last pin when initially placed. */
  defaultColSpan: number;
  /** Optional resistor 4-band color hexes. */
  bands?: [string, string, string, string];
  /** DC voltage in Volts for BATTERY components. */
  voltage?: number;
  /** LED dome color hex and forward voltage drop. */
  ledColor?: string;
  forwardVoltage?: number;
  /** Variant tag (e.g., 'Ceramic', 'Electrolytic', 'Zener', 'Junction', 'NPN', 'PNP'). */
  variant: string;
  description: string;
}

export interface PlacedAnalogComponent {
  id: string;
  defId: string;
  /** Independent hole positions for each pin of the component. */
  pins: AnalogPinPos[];
  /** Adjustable turns ratio N1:N2 for transformer components. */
  turnsRatio?: { n1: number; n2: number };
}
