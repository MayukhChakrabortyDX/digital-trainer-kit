import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { IC_MAP } from '../data/ics';
import {
  BB_LEFT_PAD,
  BB_PITCH,
  BB_SVG_H,
  BB_SVG_W,
  BREADBOARD_COLS,
  RAIL_COLS,
  clientXToBreadboardCol,
} from '../engine/simulator';
import type { PlacedIc, SimulationResult } from '../types/trainer';

interface BreadboardProps {
  board: 1 | 2;
  placedIcs: PlacedIc[];
  selectedIcId: string | null;
  onSelectIc: (id: string | null) => void;
  placingIcId: string | null;
  onPlaceIc: (icId: string, startCol: number, board: 1 | 2) => void;
  onMoveIc: (id: string, newStartCol: number, board: 1 | 2) => void;
  onRemoveIc: (id: string) => void;
  dndDraggingIcId: string | null;
  wireStart: string | null;
  simulation: SimulationResult;
  powerOn: boolean;
}

const TOP_ROWS = ['A', 'B', 'C', 'D', 'E'] as const;
const BOT_ROWS = ['F', 'G', 'H', 'I', 'J'] as const;

const ROW_Y: Record<string, number> = {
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

function colX(col: number): number {
  return BB_LEFT_PAD + (col - 1) * BB_PITCH;
}

function railHoleX(idx: number): number {
  const group = Math.floor((idx - 1) / 5);
  const offset = (idx - 1) % 5;
  const startCol = 2 + group * 6;
  return colX(startCol + offset);
}

export const Breadboard: React.FC<BreadboardProps> = React.memo(({
  board,
  placedIcs,
  selectedIcId,
  onSelectIc,
  placingIcId,
  onPlaceIc,
  onMoveIc,
  onRemoveIc,
  dndDraggingIcId,
  wireStart,
  simulation,
  powerOn,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [ghostCol, setGhostCol] = useState<number | null>(null);
  const [draggingPlaced, setDraggingPlaced] = useState<{
    id: string;
    icId: string;
    origCol: number;
    targetCol: number;
    grabOffsetCols: number;
    moved: boolean;
  } | null>(null);

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `breadboard-ravine-${board}`,
    data: { board },
  });

  // Track pointer during @dnd-kit drag so ghost preview follows cursor over the breadboard
  useEffect(() => {
    if (!dndDraggingIcId || !isOver) return;
    const def = IC_MAP[dndDraggingIcId];
    if (!def) return;
    const onMove = (e: PointerEvent) => {
      if (!svgRef.current) return;
      const centerOffset = Math.floor(def.pinCount / 4);
      setGhostCol(
        clientXToBreadboardCol(svgRef.current, e.clientX, def.pinCount, centerOffset)
      );
    };
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('pointermove', onMove);
      setGhostCol(null);
    };
  }, [dndDraggingIcId, isOver]);

  const boardIcs = useMemo(
    () => placedIcs.filter((ic) => (ic.board ?? 1) === board),
    [placedIcs, board]
  );

  // Map column -> { topPinLabel, botPinLabel } for hole tooltips
  const colPinMap = useMemo(() => {
    const map = new Map<number, { top?: string; bot?: string }>();
    for (const ic of boardIcs) {
      const def = IC_MAP[ic.icId];
      if (!def) continue;
      const half = def.pinCount / 2;
      for (const p of def.pins) {
        if (p.pin <= half) {
          const col = ic.startCol + (p.pin - 1);
          const entry = map.get(col) ?? {};
          entry.bot = `${def.name} Pin ${p.pin} (${p.name})`;
          map.set(col, entry);
        } else {
          const col = ic.startCol + (def.pinCount - p.pin);
          const entry = map.get(col) ?? {};
          entry.top = `${def.name} Pin ${p.pin} (${p.name})`;
          map.set(col, entry);
        }
      }
    }
    return map;
  }, [boardIcs]);

  const activeGhostIcId =
    draggingPlaced?.icId ?? placingIcId ?? (isOver ? dndDraggingIcId : null);
  const activeGhostDef = activeGhostIcId ? IC_MAP[activeGhostIcId] : null;
  const activeGhostCol = draggingPlaced ? draggingPlaced.targetCol : ghostCol;

  const isColRangeFree = useCallback(
    (startCol: number, span: number, ignoreIcId?: string): boolean => {
      if (startCol < 1 || startCol + span - 1 > BREADBOARD_COLS) return false;
      for (const ic of boardIcs) {
        if (ic.id === ignoreIcId) continue;
        const def = IC_MAP[ic.icId];
        if (!def) continue;
        const otherSpan = def.pinCount / 2;
        if (
          startCol <= ic.startCol + otherSpan - 1 &&
          ic.startCol <= startCol + span - 1
        ) {
          return false;
        }
      }
      return true;
    },
    [boardIcs]
  );

  const ghostValid = useMemo(() => {
    if (!activeGhostDef || activeGhostCol === null) return false;
    return isColRangeFree(
      activeGhostCol,
      activeGhostDef.pinCount / 2,
      draggingPlaced?.id
    );
  }, [activeGhostDef, activeGhostCol, draggingPlaced, isColRangeFree]);

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    if (draggingPlaced) {
      const def = IC_MAP[draggingPlaced.icId];
      if (!def) return;
      const nextCol = clientXToBreadboardCol(
        svgRef.current,
        e.clientX,
        def.pinCount,
        draggingPlaced.grabOffsetCols
      );
      setDraggingPlaced((prev) =>
        prev
          ? {
              ...prev,
              targetCol: nextCol,
              moved: prev.moved || nextCol !== prev.origCol,
            }
          : null
      );
      return;
    }
    if (placingIcId) {
      const def = IC_MAP[placingIcId];
      if (!def) return;
      const centerOffset = Math.floor(def.pinCount / 4);
      setGhostCol(
        clientXToBreadboardCol(svgRef.current, e.clientX, def.pinCount, centerOffset)
      );
    }
  };

  const handleSvgPointerUp = () => {
    if (draggingPlaced) {
      const def = IC_MAP[draggingPlaced.icId];
      if (
        def &&
        draggingPlaced.moved &&
        isColRangeFree(
          draggingPlaced.targetCol,
          def.pinCount / 2,
          draggingPlaced.id
        )
      ) {
        onMoveIc(draggingPlaced.id, draggingPlaced.targetCol, board);
      } else if (!draggingPlaced.moved) {
        onSelectIc(
          selectedIcId === draggingPlaced.id ? null : draggingPlaced.id
        );
      }
      setDraggingPlaced(null);
    }
  };

  const handleSvgClick = () => {
    if (placingIcId && ghostCol !== null && ghostValid) {
      onPlaceIc(placingIcId, ghostCol, board);
      setGhostCol(null);
    }
  };

  const prefix = `bb${board}`;

  const renderHole = (nodeId: string, cx: number, cy: number, pinTitle?: string) => {
    const isWireOrigin = wireStart === nodeId;

    return (
      <g key={nodeId} className="bb-hole-group">
        {pinTitle && <title>{pinTitle}</title>}
        <circle
          cx={cx}
          cy={cy}
          r={7.5}
          fill="transparent"
          data-node-id={nodeId}
        />
        <circle
          cx={cx}
          cy={cy}
          r={5.5}
          fill="none"
          stroke={isWireOrigin ? '#eab308' : '#0284c7'}
          strokeWidth={1.6}
          className={isWireOrigin ? 'bb-origin-ring' : 'bb-hover-ring'}
          pointerEvents="none"
        />
        {/* Chamfered ABS hole housing + dark contact slot */}
        <rect
          x={cx - 3.2}
          y={cy - 3.2}
          width={6.4}
          height={6.4}
          rx={1}
          fill="#d6d0c4"
          pointerEvents="none"
        />
        <rect
          x={cx - 2.3}
          y={cy - 2.3}
          width={4.6}
          height={4.6}
          rx={0.6}
          fill="#1b1e24"
          pointerEvents="none"
        />
      </g>
    );
  };

  return (
    <div
      ref={setDropRef}
      className={`breadboard-deck ${isOver ? 'dnd-over' : ''}`}
      data-breadboard-id={board}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${BB_SVG_W} ${BB_SVG_H}`}
        className={`breadboard-svg ${placingIcId ? 'placing-mode' : ''}`}
        data-board={board}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerLeave={() => {
          if (!dndDraggingIcId) setGhostCol(null);
          if (draggingPlaced) setDraggingPlaced(null);
        }}
        onClick={handleSvgClick}
      >
        {/* Clean White/Ivory ABS Breadboard Body */}
        <rect
          x={1}
          y={1}
          width={BB_SVG_W - 2}
          height={BB_SVG_H - 2}
          rx={6}
          fill="#f8f5ee"
          stroke={isOver ? '#0284c7' : '#cfc8ba'}
          strokeWidth={isOver ? 2.5 : 1.5}
        />

        {/* Top Power Rail Stripes */}
        <line x1={28} y1={10} x2={BB_SVG_W - 18} y2={10} stroke="#dc2626" strokeWidth={1.6} />
        <line x1={28} y1={34} x2={BB_SVG_W - 18} y2={34} stroke="#2563eb" strokeWidth={1.6} />
        <text x={15} y={20} fontSize={10} fontWeight={700} fill="#dc2626" fontFamily="JetBrains Mono">+</text>
        <text x={15} y={32} fontSize={10} fontWeight={700} fill="#2563eb" fontFamily="JetBrains Mono">−</text>

        {/* Bottom Power Rail Stripes */}
        <line x1={28} y1={185} x2={BB_SVG_W - 18} y2={185} stroke="#dc2626" strokeWidth={1.6} />
        <line x1={28} y1={209} x2={BB_SVG_W - 18} y2={209} stroke="#2563eb" strokeWidth={1.6} />
        <text x={15} y={195} fontSize={10} fontWeight={700} fill="#dc2626" fontFamily="JetBrains Mono">+</text>
        <text x={15} y={207} fontSize={10} fontWeight={700} fill="#2563eb" fontFamily="JetBrains Mono">−</text>

        {/* Recessed Center DIP Ravine */}
        <rect
          x={20}
          y={108}
          width={BB_SVG_W - 34}
          height={14}
          rx={2}
          fill="#ded8ca"
          stroke="#c9c1b0"
          strokeWidth={1}
        />

        <text
          x={BB_SVG_W - 20}
          y={118}
          textAnchor="end"
          fontSize={8}
          fontWeight={700}
          fill="#94a3b8"
          fontFamily="JetBrains Mono"
        >
          BB-{board}
        </text>

        {/* Column Numbers */}
        {Array.from({ length: BREADBOARD_COLS }, (_, i) => i + 1).map((col) => {
          if (col !== 1 && col % 5 !== 0) return null;
          const x = colX(col);
          return (
            <text
              key={`lbl-${col}`}
              x={x}
              y={44}
              textAnchor="middle"
              fontSize={7.5}
              fontWeight={600}
              fill="#78716c"
              fontFamily="JetBrains Mono"
            >
              {col}
            </text>
          );
        })}

        {/* Row Letters */}
        {TOP_ROWS.map((r) => (
          <text
            key={`row-l-${r}`}
            x={18}
            y={ROW_Y[r] + 3}
            textAnchor="middle"
            fontSize={8}
            fontWeight={700}
            fill="#78716c"
            fontFamily="JetBrains Mono"
          >
            {r}
          </text>
        ))}
        {BOT_ROWS.map((r) => (
          <text
            key={`row-l-${r}`}
            x={18}
            y={ROW_Y[r] + 3}
            textAnchor="middle"
            fontSize={8}
            fontWeight={700}
            fill="#78716c"
            fontFamily="JetBrains Mono"
          >
            {r}
          </text>
        ))}

        {/* Power Rail Holes */}
        {Array.from({ length: RAIL_COLS }, (_, i) => i + 1).map((idx) => {
          const x = railHoleX(idx);
          return (
            <React.Fragment key={`rails-${idx}`}>
              {renderHole(`${prefix}:top+:${idx}`, x, ROW_Y['top+'])}
              {renderHole(`${prefix}:top-:${idx}`, x, ROW_Y['top-'])}
              {renderHole(`${prefix}:bot+:${idx}`, x, ROW_Y['bot+'])}
              {renderHole(`${prefix}:bot-:${idx}`, x, ROW_Y['bot-'])}
            </React.Fragment>
          );
        })}

        {/* Main Terminal Strip Holes */}
        {Array.from({ length: BREADBOARD_COLS }, (_, i) => i + 1).map((col) => {
          const x = colX(col);
          const pinInfo = colPinMap.get(col);
          return (
            <React.Fragment key={`col-${col}`}>
              {TOP_ROWS.map((r) =>
                renderHole(
                  `${prefix}:${r}:${col}`,
                  x,
                  ROW_Y[r],
                  pinInfo?.top ? `BB${board} ${r}${col} • ${pinInfo.top}` : undefined
                )
              )}
              {BOT_ROWS.map((r) =>
                renderHole(
                  `${prefix}:${r}:${col}`,
                  x,
                  ROW_Y[r],
                  pinInfo?.bot ? `BB${board} ${r}${col} • ${pinInfo.bot}` : undefined
                )
              )}
            </React.Fragment>
          );
        })}

        {/* Ghost IC Preview */}
        {activeGhostDef && activeGhostCol !== null && (
          <g opacity={0.85} pointerEvents="none">
            <rect
              x={colX(activeGhostCol) - 5}
              y={104}
              width={(activeGhostDef.pinCount / 2 - 1) * BB_PITCH + 10}
              height={22}
              rx={3}
              fill={ghostValid ? '#22c55e33' : '#ef444433'}
              stroke={ghostValid ? '#16a34a' : '#dc2626'}
              strokeWidth={2}
              strokeDasharray="4 2"
            />
            <text
              x={
                colX(activeGhostCol) +
                ((activeGhostDef.pinCount / 2 - 1) * BB_PITCH) / 2
              }
              y={118.5}
              textAnchor="middle"
              fontSize={9.5}
              fontWeight={700}
              fill={ghostValid ? '#15803d' : '#b91c1c'}
              fontFamily="JetBrains Mono"
            >
              {activeGhostDef.name}
            </text>
          </g>
        )}

        {/* Placed DIP ICs */}
        {boardIcs.map((ic) => {
          const def = IC_MAP[ic.icId];
          if (!def) return null;
          const span = def.pinCount / 2;
          const xStart = colX(ic.startCol);
          const bodyX = xStart - 5;
          const bodyW = (span - 1) * BB_PITCH + 10;
          const bodyY = 104;
          const bodyH = 22;
          const isSelected = selectedIcId === ic.id;
          const isBeingDragged = draggingPlaced?.id === ic.id;
          const pwr = simulation.icPowerStatus[ic.id];
          const powered = powerOn && pwr?.powered;

          return (
            <g
              key={ic.id}
              className="placed-ic-group"
              opacity={isBeingDragged && draggingPlaced.moved ? 0.35 : 1}
              onPointerDown={(e) => {
                if (e.button !== 0 || placingIcId || wireStart) return;
                e.stopPropagation();
                let grabOffsetCols = Math.floor(span / 2);
                if (svgRef.current) {
                  const pointerCol = clientXToBreadboardCol(
                    svgRef.current,
                    e.clientX,
                    def.pinCount
                  );
                  grabOffsetCols = Math.max(
                    0,
                    Math.min(span - 1, pointerCol - ic.startCol)
                  );
                }
                setDraggingPlaced({
                  id: ic.id,
                  icId: ic.icId,
                  origCol: ic.startCol,
                  targetCol: ic.startCol,
                  grabOffsetCols,
                  moved: false,
                });
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onRemoveIc(ic.id);
              }}
              style={{
                cursor: placingIcId
                  ? 'crosshair'
                  : isBeingDragged
                    ? 'grabbing'
                    : 'grab',
              }}
            >
              <title>{`${def.name} (BB-${board} Cols ${ic.startCol}–${ic.startCol + span - 1}) • Drag to move, Right-click to remove`}</title>

              {Array.from({ length: span }, (_, i) => {
                const px = colX(ic.startCol + i);
                return (
                  <React.Fragment key={`pins-${i}`}>
                    <rect
                      x={px - 2}
                      y={ROW_Y.E - 1}
                      width={4}
                      height={5}
                      rx={0.6}
                      fill="#cbd5e1"
                      stroke="#64748b"
                      strokeWidth={0.5}
                    />
                    <rect
                      x={px - 2}
                      y={ROW_Y.F - 4}
                      width={4}
                      height={5}
                      rx={0.6}
                      fill="#cbd5e1"
                      stroke="#64748b"
                      strokeWidth={0.5}
                    />
                  </React.Fragment>
                );
              })}

              {isSelected && (
                <rect
                  x={bodyX - 2.5}
                  y={bodyY - 2.5}
                  width={bodyW + 5}
                  height={bodyH + 5}
                  rx={4}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={2}
                />
              )}

              <rect
                x={bodyX}
                y={bodyY}
                width={bodyW}
                height={bodyH}
                rx={2.5}
                fill="#1e222b"
                stroke="#0f172a"
                strokeWidth={1.1}
              />

              <path
                d={`M ${bodyX} ${bodyY + 6} A 5 5 0 0 1 ${bodyX} ${bodyY + 16}`}
                fill="#334155"
              />

              <circle cx={bodyX + 6} cy={bodyY + bodyH - 4.5} r={1.8} fill="#94a3b8" />

              <text
                x={bodyX + bodyW / 2 + 2}
                y={bodyY + 14.5}
                textAnchor="middle"
                fontSize={9}
                fontWeight={700}
                fill="#e2e8f0"
                fontFamily="JetBrains Mono"
                letterSpacing={0.5}
              >
                {def.name}
              </text>

              <circle
                cx={bodyX + bodyW - 5}
                cy={bodyY + 5}
                r={2.5}
                fill={!powerOn ? '#475569' : powered ? '#22c55e' : '#f59e0b'}
              />

              {/* Pinout labels when IC is selected */}
              {isSelected &&
                def.pins.map((p) => {
                  const isBottom = p.pin <= span;
                  const col = isBottom
                    ? ic.startCol + (p.pin - 1)
                    : ic.startCol + (def.pinCount - p.pin);
                  const px = colX(col);
                  const py = isBottom ? bodyY + bodyH + 8 : bodyY - 2;
                  const fill =
                    p.direction === 'VCC'
                      ? '#dc2626'
                      : p.direction === 'GND'
                        ? '#334155'
                        : p.direction === 'OUTPUT'
                          ? '#0369a1'
                          : '#475569';
                  return (
                    <text
                      key={`pin-lbl-${p.pin}`}
                      x={px}
                      y={py}
                      textAnchor="middle"
                      fontSize={6.5}
                      fontWeight={700}
                      fill={fill}
                      fontFamily="JetBrains Mono"
                      pointerEvents="none"
                    >
                      {p.name}
                    </text>
                  );
                })}
            </g>
          );
        })}
      </svg>
    </div>
  );
});
