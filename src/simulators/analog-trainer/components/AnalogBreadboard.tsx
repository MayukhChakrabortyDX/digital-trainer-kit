import React, { useCallback, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  ANALOG_TERMINAL_ROWS as ALL_ROWS,
  ANALOG_BB_COLS,
  ANALOG_BB_SVG_H,
  ANALOG_BB_SVG_W,
  ANALOG_RAIL_COLS,
  ANALOG_ROW_Y as ROW_Y,
  analogColX,
  analogPinToXY,
  analogRailHoleX,
  buildDefaultPins,
  clientPointToAnalogHole,
} from '../data/breadboardGeometry';
import { getAnalogComponentDef } from '../data/components';
import type {
  AnalogPinPos,
  AnalogRow,
  PlacedAnalogComponent,
} from '../types/analog';
import { AnalogComponentSvg } from './AnalogComponentGraphic';

interface AnalogBreadboardProps {
  board: 1 | 2;
  placedComponents: PlacedAnalogComponent[];
  ledGlows: Record<string, number>;
  selectedCompId: string | null;
  placingDefId: string | null;
  dndDraggingDefId: string | null;
  dndGhost: { row: AnalogRow; startCol: number } | null;
  wireStart: string | null;
  redProbe: string | null;
  comProbe: string | null;
  fgOutProbe: string | null;
  fgGndProbe: string | null;
  oscCh1Probe: string | null;
  oscCh2Probe: string | null;
  oscGndProbe: string | null;
  psuCh1PosProbe: string | null;
  psuCh1NegProbe: string | null;
  psuCh2PosProbe: string | null;
  psuCh2NegProbe: string | null;
  ctrlHeld: boolean;
  movingPreview: {
    id: string;
    defId: string;
    pins: AnalogPinPos[];
    moved: boolean;
  } | null;
  onPlaceComponent: (
    defId: string,
    row: AnalogRow,
    startCol: number,
    board: 1 | 2
  ) => void;
  onStartMovePin: (comp: PlacedAnalogComponent, pinIdx: number) => void;
  onStartMoveComponent: (
    comp: PlacedAnalogComponent,
    anchorPinIdx: number
  ) => void;
  onSelectComponent: (id: string) => void;
  onRemoveComponent: (id: string) => void;
  onStartMoveProbe: (
    probe:
      | 'red'
      | 'com'
      | 'fg-out'
      | 'fg-gnd'
      | 'osc-ch1'
      | 'osc-ch2'
      | 'osc-gnd'
      | 'psu-ch1-pos'
      | 'psu-ch1-neg'
      | 'psu-ch2-pos'
      | 'psu-ch2-neg'
  ) => void;
  onDetachProbe: (
    probe:
      | 'red'
      | 'com'
      | 'fg-out'
      | 'fg-gnd'
      | 'osc-ch1'
      | 'osc-ch2'
      | 'osc-gnd'
      | 'psu-ch1-pos'
      | 'psu-ch1-neg'
      | 'psu-ch2-pos'
      | 'psu-ch2-neg'
  ) => void;
}

export const AnalogBreadboard: React.FC<AnalogBreadboardProps> = React.memo(({
  board,
  placedComponents,
  ledGlows,
  selectedCompId,
  placingDefId,
  dndDraggingDefId,
  dndGhost,
  wireStart,
  redProbe,
  comProbe,
  fgOutProbe,
  fgGndProbe,
  oscCh1Probe,
  oscCh2Probe,
  oscGndProbe,
  psuCh1PosProbe,
  psuCh1NegProbe,
  psuCh2PosProbe,
  psuCh2NegProbe,
  ctrlHeld,
  movingPreview,
  onPlaceComponent,
  onStartMovePin,
  onStartMoveComponent,
  onSelectComponent,
  onRemoveComponent,
  onStartMoveProbe,
  onDetachProbe,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [ghost, setGhost] = useState<{ row: AnalogRow; startCol: number } | null>(
    null
  );

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `analog-bb-${board}`,
    data: { board },
  });

  const activeDefId = placingDefId || dndDraggingDefId;
  const activeDef = activeDefId ? getAnalogComponentDef(activeDefId) : undefined;

  const handleSvgMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (!placingDefId || !activeDef) {
        if (ghost !== null) setGhost(null);
        return;
      }
      const centerOffset = Math.floor(activeDef.defaultColSpan / 2);
      const next = clientPointToAnalogHole(
        e.currentTarget,
        e.clientX,
        e.clientY,
        activeDef.defaultColSpan,
        centerOffset
      );
      setGhost(next);
    },
    [placingDefId, activeDef, ghost]
  );

  const handleSvgClick = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (!placingDefId || !activeDef) return;
      const centerOffset = Math.floor(activeDef.defaultColSpan / 2);
      const target = clientPointToAnalogHole(
        e.currentTarget,
        e.clientX,
        e.clientY,
        activeDef.defaultColSpan,
        centerOffset
      );
      onPlaceComponent(placingDefId, target.row, target.startCol, board);
      setGhost(null);
    },
    [placingDefId, activeDef, board, onPlaceComponent]
  );

  const boardComponents = placedComponents.filter((c) =>
    c.pins.some((p) => p.board === board)
  );
  const effectiveGhost = dndGhost ?? (placingDefId ? ghost : null);

  return (
    <div
      ref={setDropRef}
      className={`breadboard-container ${isOver ? 'drop-active' : ''}`}
    >
      <svg
        ref={svgRef}
        data-board={board}
        className="breadboard-svg"
        viewBox={`0 0 ${ANALOG_BB_SVG_W} ${ANALOG_BB_SVG_H}`}
        preserveAspectRatio="xMidYMid meet"
        onMouseMove={handleSvgMouseMove}
        onMouseLeave={() => setGhost(null)}
        onClick={handleSvgClick}
        style={{ cursor: placingDefId ? 'crosshair' : 'default' }}
      >
        <rect
          x="2"
          y="2"
          width={ANALOG_BB_SVG_W - 4}
          height={ANALOG_BB_SVG_H - 4}
          rx="6"
          fill="#f7f6f0"
          stroke="#cbd5e1"
          strokeWidth="1.5"
        />

        {/* Top & Bottom Power Rail Lines */}
        <line x1="28" y1="8" x2={ANALOG_BB_SVG_W - 22} y2="8" stroke="#dc2626" strokeWidth="1.6" />
        <line x1="28" y1="35" x2={ANALOG_BB_SVG_W - 22} y2="35" stroke="#2563eb" strokeWidth="1.6" />
        <line x1="28" y1="184" x2={ANALOG_BB_SVG_W - 22} y2="184" stroke="#dc2626" strokeWidth="1.6" />
        <line x1="28" y1="210" x2={ANALOG_BB_SVG_W - 22} y2="210" stroke="#2563eb" strokeWidth="1.6" />

        <text x="16" y="19" fontSize="11" fontWeight="700" fill="#dc2626" textAnchor="middle">+</text>
        <text x="16" y="31" fontSize="12" fontWeight="700" fill="#2563eb" textAnchor="middle">−</text>
        <text x="16" y="194" fontSize="11" fontWeight="700" fill="#dc2626" textAnchor="middle">+</text>
        <text x="16" y="206" fontSize="12" fontWeight="700" fill="#2563eb" textAnchor="middle">−</text>

        {/* Center Ravine */}
        <rect
          x="26"
          y="108"
          width={ANALOG_BB_SVG_W - 44}
          height="14"
          rx="2"
          fill="#e2dfd3"
          stroke="#d1cdbf"
          strokeWidth="0.8"
        />
        <text
          x={ANALOG_BB_SVG_W - 30}
          y="118"
          fontSize="9"
          fontWeight="700"
          fill="#64748b"
          fontFamily="var(--font-mono)"
          textAnchor="end"
        >
          BB-{board}
        </text>

        {/* Column Labels */}
        {Array.from({ length: ANALOG_BB_COLS }, (_, idx) => {
          const col = idx + 1;
          if (col !== 1 && col % 5 !== 0) return null;
          return (
            <text
              key={`clbl-${col}`}
              x={analogColX(col)}
              y="44"
              fontSize="7.5"
              fontWeight="600"
              fill="#64748b"
              textAnchor="middle"
              fontFamily="var(--font-mono)"
            >
              {col}
            </text>
          );
        })}

        {/* Row Labels */}
        {ALL_ROWS.map((r) => (
          <text
            key={`rlbl-${r}`}
            x="16"
            y={ROW_Y[r] + 3}
            fontSize="8.5"
            fontWeight="700"
            fill="#64748b"
            textAnchor="middle"
            fontFamily="var(--font-mono)"
          >
            {r}
          </text>
        ))}

        {/* Power Rail Holes */}
        {(['top+', 'top-', 'bot+', 'bot-'] as const).map((railKey) =>
          Array.from({ length: ANALOG_RAIL_COLS }, (_, idx) => {
            const x = analogRailHoleX(idx + 1);
            const y = ROW_Y[railKey];
            const nodeId = `bb${board}:${railKey}:${idx + 1}`;
            const isOrigin = wireStart === nodeId;
            return (
              <g
                key={nodeId}
                className="bb-hole-group"
                data-node-id={nodeId}
              >
                <rect x={x - 5} y={y - 5} width="10" height="10" fill="transparent" />
                <rect x={x - 2.3} y={y - 2.3} width="4.6" height="4.6" rx="0.9" fill="#1e293b" />
                <circle
                  className={isOrigin ? 'bb-origin-ring' : 'bb-hover-ring'}
                  cx={x}
                  cy={y}
                  r="4.2"
                  fill="none"
                  stroke={isOrigin ? '#fbbf24' : '#38bdf8'}
                  strokeWidth="1.2"
                  pointerEvents="none"
                />
              </g>
            );
          })
        )}

        {/* Terminal Strip Holes (A-J x 1-50) */}
        {ALL_ROWS.map((row) =>
          Array.from({ length: ANALOG_BB_COLS }, (_, idx) => {
            const col = idx + 1;
            const x = analogColX(col);
            const y = ROW_Y[row];
            const nodeId = `bb${board}:${row}:${col}`;
            const isOrigin = wireStart === nodeId;
            return (
              <g
                key={nodeId}
                className="bb-hole-group"
                data-node-id={nodeId}
              >
                <rect x={x - 5} y={y - 5} width="10" height="10" fill="transparent" />
                <rect x={x - 2.3} y={y - 2.3} width="4.6" height="4.6" rx="0.9" fill="#1e293b" />
                <circle
                  className={isOrigin ? 'bb-origin-ring' : 'bb-hover-ring'}
                  cx={x}
                  cy={y}
                  r="4.2"
                  fill="none"
                  stroke={isOrigin ? '#fbbf24' : '#38bdf8'}
                  strokeWidth="1.2"
                  pointerEvents="none"
                />
              </g>
            );
          })
        )}

        {/* Placement Ghost Preview + Target Pin Landing Rings */}
        {activeDef && effectiveGhost && (() => {
          const ghostPins = buildDefaultPins(
            board,
            effectiveGhost.row,
            effectiveGhost.startCol,
            activeDef.pinCount,
            activeDef.defaultColSpan
          );
          const pts = ghostPins.map(analogPinToXY);
          return (
            <g pointerEvents="none">
              {pts.map((pt, i) => (
                <circle
                  key={`ghost-pin-${i}`}
                  cx={pt.x}
                  cy={pt.y}
                  r="5.2"
                  fill="rgba(14, 165, 233, 0.22)"
                  stroke="#0284c7"
                  strokeWidth="1.6"
                />
              ))}
              <AnalogComponentSvg def={activeDef} points={pts} isGhost />
            </g>
          );
        })()}

        {/* Placed Analog Components */}
        {boardComponents.map((comp) => {
          const def = getAnalogComponentDef(comp.defId);
          if (!def) return null;
          const isMoving = movingPreview?.id === comp.id && movingPreview.moved;
          if (isMoving) return null;

          const pts = comp.pins.map(analogPinToXY);
          const isSelected = selectedCompId === comp.id;

          const p0 = pts[0];
          const p1 = pts[1] ?? pts[0];
          const bodyCx =
            pts.length === 3
              ? (pts[0].x + pts[1].x + pts[2].x) / 3
              : (p0.x + p1.x) / 2;
          const bodyCy =
            pts.length === 3
              ? Math.max(20, Math.min(pts[0].y, pts[1].y, pts[2].y) - 10)
              : (p0.y + p1.y) / 2;
          const bodyAngle =
            pts.length === 3
              ? 0
              : (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
          const hitW = pts.length === 3 ? 24 : 28;
          const hitH = pts.length === 3 ? 16 : 13;

          return (
            <g
              key={comp.id}
              pointerEvents={wireStart ? 'none' : undefined}
            >
              {/* Compact Ctrl+Drag Body Hit Area (only covers the component body, never adjacent rows) */}
              <g
                onClick={(e) => {
                  if (placingDefId) return;
                  e.stopPropagation();
                  onSelectComponent(comp.id);
                }}
                onMouseDown={(e) => {
                  if (e.button !== 0 || placingDefId) return;
                  if (e.ctrlKey) {
                    e.stopPropagation();
                    onStartMoveComponent(comp, 0);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onRemoveComponent(comp.id);
                }}
                style={{
                  cursor: placingDefId
                    ? 'crosshair'
                    : ctrlHeld
                      ? 'move'
                      : 'pointer',
                }}
              >
                <title>{`${def.name} • Drag any pin independently • Ctrl+Drag body to move • Right-click to remove`}</title>
                <g transform={`translate(${bodyCx}, ${bodyCy}) rotate(${bodyAngle})`}>
                  <rect
                    x={-hitW / 2}
                    y={-hitH / 2}
                    width={hitW}
                    height={hitH}
                    rx={4}
                    fill="transparent"
                  />
                </g>
                <AnalogComponentSvg
                  def={def}
                  points={pts}
                  isSelected={isSelected}
                  ledGlow={ledGlows[comp.id] ?? 0}
                />
              </g>

              {/* Independent Draggable Pin Handles (do not block clicks on holes) */}
              {pts.map((pt, pinIdx) => {
                const pinPos = comp.pins[pinIdx];
                const pinNodeId = `bb${pinPos.board}:${pinPos.row}:${pinPos.col}`;
                return (
                  <g
                    key={`pin-handle-${comp.id}-${pinIdx}`}
                    data-pin-hole-id={pinNodeId}
                    onMouseDown={(e) => {
                    if (e.button !== 0 || placingDefId) return;
                    e.stopPropagation();
                    if (e.ctrlKey) {
                      onStartMoveComponent(comp, pinIdx);
                    } else {
                      onStartMovePin(comp, pinIdx);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onRemoveComponent(comp.id);
                  }}
                  style={{ cursor: placingDefId ? 'crosshair' : ctrlHeld ? 'move' : 'grab' }}
                >
                  <circle cx={pt.x} cy={pt.y} r="5.2" fill="transparent" />
                  <circle
                    className="analog-pin-handle"
                    cx={pt.x}
                    cy={pt.y}
                    r="3.8"
                    fill="rgba(250, 204, 21, 0.25)"
                    stroke="#f59e0b"
                    strokeWidth="1.2"
                  />
                </g>
                );
              })}
            </g>
          );
        })}

        {/* Moving Pin / Ctrl+Drag Preview on Target Board */}
        {movingPreview &&
          movingPreview.moved &&
          movingPreview.pins.every((p) => p.board === board) &&
          (() => {
            const def = getAnalogComponentDef(movingPreview.defId);
            if (!def) return null;
            const pts = movingPreview.pins.map(analogPinToXY);
            return (
              <g pointerEvents="none">
                {pts.map((pt, i) => (
                  <circle
                    key={`move-pin-${i}`}
                    cx={pt.x}
                    cy={pt.y}
                    r="5.2"
                    fill="rgba(14, 165, 233, 0.22)"
                    stroke="#0284c7"
                    strokeWidth="1.6"
                  />
                ))}
                <AnalogComponentSvg
                  def={def}
                  points={pts}
                  isGhost
                  isSelected
                />
              </g>
            );
          })()}

        {/* Stylized Multimeter, FG & Oscilloscope Test Probes (Draggable + Right-click to detach) */}
        {[
          { kind: 'red' as const, node: redProbe, body: '#dc2626', accent: '#f87171', label: 'DMM RED (+)' },
          { kind: 'com' as const, node: comProbe, body: '#1f2937', accent: '#4b5563', label: 'DMM COM (−)' },
          { kind: 'fg-out' as const, node: fgOutProbe, body: '#d97706', accent: '#fbbf24', label: 'FG OUT (+)' },
          { kind: 'fg-gnd' as const, node: fgGndProbe, body: '#334155', accent: '#64748b', label: 'FG GND (−)' },
          { kind: 'osc-ch1' as const, node: oscCh1Probe, body: '#ca8a04', accent: '#facc15', label: 'SCOPE CH1' },
          { kind: 'osc-ch2' as const, node: oscCh2Probe, body: '#0284c7', accent: '#38bdf8', label: 'SCOPE CH2' },
          { kind: 'osc-gnd' as const, node: oscGndProbe, body: '#334155', accent: '#64748b', label: 'SCOPE GND' },
          { kind: 'psu-ch1-pos' as const, node: psuCh1PosProbe, body: '#dc2626', accent: '#fca5a5', label: 'PSU CH1 +' },
          { kind: 'psu-ch1-neg' as const, node: psuCh1NegProbe, body: '#1e293b', accent: '#475569', label: 'PSU CH1 −' },
          { kind: 'psu-ch2-pos' as const, node: psuCh2PosProbe, body: '#ea580c', accent: '#fdba74', label: 'PSU CH2 +' },
          { kind: 'psu-ch2-neg' as const, node: psuCh2NegProbe, body: '#334155', accent: '#64748b', label: 'PSU CH2 −' },
        ].map((probe) => {
          if (!probe.node || !probe.node.startsWith(`bb${board}:`)) return null;
          const [, row, colStr] = probe.node.split(':');
          const pt = analogPinToXY({
            board,
            row: row as AnalogRow,
            col: Number(colStr),
          });
          return (
            <g
              key={`probe-${probe.kind}`}
              transform={`translate(${pt.x}, ${pt.y})`}
              onMouseDown={(e) => {
                if (e.button !== 0 || placingDefId) return;
                e.stopPropagation();
                onStartMoveProbe(probe.kind);
              }}
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onDetachProbe(probe.kind);
              }}
              style={{ cursor: 'grab' }}
            >
              <title>{`${probe.label} Probe (${row}${colStr}) • Drag to move • Right-click to detach`}</title>
              {/* Contact ring on hole */}
              <circle cx={0} cy={0} r="4.6" fill="none" stroke={probe.body} strokeWidth="1.6" />
              <g transform="rotate(24)">
                {/* Invisible hit box covering needle + handle */}
                <rect x={-7} y={-44} width="14" height="48" fill="transparent" />
                {/* Steel Needle Tip */}
                <line
                  x1={0}
                  y1={0}
                  x2={0}
                  y2={-13}
                  stroke="#94a3b8"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <line
                  x1={-0.3}
                  y1={0}
                  x2={-0.3}
                  y2={-13}
                  stroke="#f8fafc"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
                {/* Tapered Cone Collar */}
                <polygon
                  points="-2.2,-13 2.2,-13 3.4,-20 -3.4,-20"
                  fill={probe.body}
                  stroke="#0f172a"
                  strokeWidth="0.5"
                />
                {/* Finger Guard Flange */}
                <rect
                  x={-5}
                  y={-22}
                  width="10"
                  height="2.4"
                  rx="1.2"
                  fill={probe.body}
                  stroke="#0f172a"
                  strokeWidth="0.5"
                />
                {/* Ribbed Insulated Handle */}
                <rect
                  x={-3.3}
                  y={-42}
                  width="6.6"
                  height="20"
                  rx="2"
                  fill={probe.body}
                  stroke="#0f172a"
                  strokeWidth="0.6"
                />
                <line x1={-1.8} y1={-40} x2={-1.8} y2={-24} stroke={probe.accent} strokeWidth="1" />
                {[-37, -34, -31, -28, -25].map((ry) => (
                  <line
                    key={ry}
                    x1={-2.5}
                    y1={ry}
                    x2={2.5}
                    y2={ry}
                    stroke="rgba(15, 23, 42, 0.35)"
                    strokeWidth="0.8"
                  />
                ))}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
});
