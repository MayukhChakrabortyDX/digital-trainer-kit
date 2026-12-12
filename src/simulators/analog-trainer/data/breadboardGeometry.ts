import {
  BB_LEFT_PAD,
  BB_PITCH,
  BB_SVG_H,
  BB_SVG_W,
  BREADBOARD_COLS,
  RAIL_COLS,
} from '../../ic-trainer/engine/simulator';
import type { AnalogPinPos, AnalogRow } from '../types/analog';

export {
  BB_LEFT_PAD as ANALOG_BB_LEFT_PAD,
  BB_PITCH as ANALOG_BB_PITCH,
  BB_SVG_H as ANALOG_BB_SVG_H,
  BB_SVG_W as ANALOG_BB_SVG_W,
  BREADBOARD_COLS as ANALOG_BB_COLS,
  RAIL_COLS as ANALOG_RAIL_COLS,
};

export const ANALOG_TOP_ROWS: AnalogRow[] = ['A', 'B', 'C', 'D', 'E'];
export const ANALOG_BOT_ROWS: AnalogRow[] = ['F', 'G', 'H', 'I', 'J'];
export const ANALOG_TERMINAL_ROWS: AnalogRow[] = [
  ...ANALOG_TOP_ROWS,
  ...ANALOG_BOT_ROWS,
];

export const ANALOG_ROW_ORDER: AnalogRow[] = [
  'top+',
  'top-',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'bot+',
  'bot-',
];

export const ANALOG_ROW_Y: Record<AnalogRow, number> = {
  'top+': 16,
  'top-': 28,
  A: 52,
  B: 64,
  C: 76,
  D: 88,
  E: 100,
  F: 130,
  G: 142,
  H: 154,
  I: 166,
  J: 178,
  'bot+': 191,
  'bot-': 203,
};

export function analogColX(col: number): number {
  return BB_LEFT_PAD + (col - 1) * BB_PITCH;
}

export function analogRailHoleX(idx: number): number {
  const group = Math.floor((idx - 1) / 5);
  const offset = (idx - 1) % 5;
  const startCol = 2 + group * 6;
  return analogColX(startCol + offset);
}

export function isRailRow(row: AnalogRow): boolean {
  return row === 'top+' || row === 'top-' || row === 'bot+' || row === 'bot-';
}

export function analogPinToXY(pin: AnalogPinPos): { x: number; y: number } {
  return {
    x: isRailRow(pin.row) ? analogRailHoleX(pin.col) : analogColX(pin.col),
    y: ANALOG_ROW_Y[pin.row],
  };
}

export function clientPointToAnalogHole(
  svgEl: SVGSVGElement,
  clientX: number,
  clientY: number,
  colSpan = 0,
  grabOffsetCols = 0
): { row: AnalogRow; startCol: number } {
  const rect = svgEl.getBoundingClientRect();
  const relX = ((clientX - rect.left) / rect.width) * BB_SVG_W;
  const relY = ((clientY - rect.top) / rect.height) * BB_SVG_H;

  let closestRow: AnalogRow = 'E';
  let minDist = Infinity;
  for (const r of ANALOG_TERMINAL_ROWS) {
    const d = Math.abs(ANALOG_ROW_Y[r] - relY);
    if (d < minDist) {
      minDist = d;
      closestRow = r;
    }
  }

  const rawCol =
    Math.round((relX - BB_LEFT_PAD) / BB_PITCH) + 1 - grabOffsetCols;
  const maxStart = BREADBOARD_COLS - colSpan;
  const startCol = Math.max(1, Math.min(maxStart, rawCol));

  return { row: closestRow, startCol };
}

export function clientPointToAnyPin(
  svgEl: SVGSVGElement,
  clientX: number,
  clientY: number,
  board: 1 | 2
): AnalogPinPos {
  const rect = svgEl.getBoundingClientRect();
  const relX = ((clientX - rect.left) / rect.width) * BB_SVG_W;
  const relY = ((clientY - rect.top) / rect.height) * BB_SVG_H;

  let closestRow: AnalogRow = 'E';
  let minDist = Infinity;
  for (const r of ANALOG_ROW_ORDER) {
    const d = Math.abs(ANALOG_ROW_Y[r] - relY);
    if (d < minDist) {
      minDist = d;
      closestRow = r;
    }
  }

  if (isRailRow(closestRow)) {
    let bestCol = 1;
    let bestDx = Infinity;
    for (let idx = 1; idx <= RAIL_COLS; idx++) {
      const dx = Math.abs(analogRailHoleX(idx) - relX);
      if (dx < bestDx) {
        bestDx = dx;
        bestCol = idx;
      }
    }
    return { board, row: closestRow, col: bestCol };
  }

  const rawCol = Math.round((relX - BB_LEFT_PAD) / BB_PITCH) + 1;
  const col = Math.max(1, Math.min(BREADBOARD_COLS, rawCol));
  return { board, row: closestRow, col };
}

export function buildDefaultPins(
  board: 1 | 2,
  row: AnalogRow,
  startCol: number,
  pinCount: 2 | 3 | 4,
  colSpan: number
): AnalogPinPos[] {
  if (pinCount === 4) {
    return [
      { board, row, col: startCol },
      { board, row, col: startCol + 1 },
      { board, row, col: startCol + colSpan - 1 },
      { board, row, col: startCol + colSpan },
    ];
  }
  if (pinCount === 3) {
    return [
      { board, row, col: startCol },
      { board, row, col: startCol + 1 },
      { board, row, col: startCol + colSpan },
    ];
  }
  return [
    { board, row, col: startCol },
    { board, row, col: startCol + colSpan },
  ];
}
