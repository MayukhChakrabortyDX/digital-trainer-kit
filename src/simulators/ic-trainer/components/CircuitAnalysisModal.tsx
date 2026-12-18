import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkNode } from 'elkjs';
import { analyzeDigitalCircuit } from '../engine/circuitAnalyzer';
import type {
  AnalyzedGateNode,
  BooleanExpressionResult,
  CircuitAnalysisReport,
} from '../engine/circuitAnalyzer';
import type { IcDefinition, JumperWire, PlacedIc } from '../types/trainer';

interface CircuitAnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  placedIcs: PlacedIc[];
  wires: JumperWire[];
}

function LogicGateShape({
  gate,
  x,
  y,
  w,
  h,
}: {
  gate: AnalyzedGateNode;
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  const cy = y + h / 2;
  const stroke = '#0f172a';
  const fill = '#eef7ee';

  if (gate.kind === 'NOT') {
    const r = 4;
    const triRight = x + w - 10;
    return (
      <g>
        <polygon
          points={`${x + 4},${y + 4} ${triRight},${cy} ${x + 4},${y + h - 4}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={1.6}
        />
        <circle cx={triRight + r} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={1.6} />
      </g>
    );
  }

  if (gate.kind === 'AND' || gate.kind === 'NAND') {
    const hasBubble = gate.kind === 'NAND';
    const bodyW = hasBubble ? w - 12 : w - 6;
    const r = h / 2 - 2;
    const rx = x + bodyW - r;
    const d = `M ${x + 4} ${y + 2} L ${rx} ${y + 2} A ${r} ${r} 0 0 1 ${rx} ${y + h - 2} L ${x + 4} ${y + h - 2} Z`;
    return (
      <g>
        <path d={d} fill={fill} stroke={stroke} strokeWidth={1.6} />
        {hasBubble && (
          <circle cx={x + bodyW + 4} cy={cy} r={3.8} fill={fill} stroke={stroke} strokeWidth={1.6} />
        )}
      </g>
    );
  }

  if (gate.kind === 'OR' || gate.kind === 'NOR' || gate.kind === 'XOR') {
    const hasBubble = gate.kind === 'NOR';
    const isXor = gate.kind === 'XOR';
    const leftX = isXor ? x + 10 : x + 4;
    const rightX = hasBubble ? x + w - 10 : x + w - 4;
    const d = `M ${leftX} ${y + 2} Q ${leftX + (rightX - leftX) * 0.55} ${y + 2} ${rightX} ${cy} Q ${leftX + (rightX - leftX) * 0.55} ${y + h - 2} ${leftX} ${y + h - 2} Q ${leftX + 10} ${cy} ${leftX} ${y + 2} Z`;
    return (
      <g>
        {isXor && (
          <path
            d={`M ${x + 4} ${y + 2} Q ${x + 14} ${cy} ${x + 4} ${y + h - 2}`}
            fill="none"
            stroke={stroke}
            strokeWidth={1.6}
          />
        )}
        <path d={d} fill={fill} stroke={stroke} strokeWidth={1.6} />
        {hasBubble && (
          <circle cx={rightX + 4} cy={cy} r={3.8} fill={fill} stroke={stroke} strokeWidth={1.6} />
        )}
      </g>
    );
  }

  return (
    <rect
      x={x + 2}
      y={y + 2}
      width={w - 4}
      height={h - 4}
      rx={4}
      fill="#eff6ff"
      stroke="#1e40af"
      strokeWidth={1.6}
    />
  );
}

const elkInstance = new ELK();

interface ElkRenderNode {
  id: string;
  kind: 'IN' | 'IN_GROUP' | 'OUT' | 'GATE';
  label: string;
  groupIndex?: number;
  groupInputs?: { label: string; portY: number }[];
  gate?: AnalyzedGateNode;
  x: number;
  y: number;
  w: number;
  h: number;
  inPortOffsets: { x: number; y: number; pin?: number }[];
  outPortOffsets: { x: number; y: number; pin?: number }[];
}

interface ElkRenderLayout {
  svgW: number;
  svgH: number;
  nodes: ElkRenderNode[];
  paths: string[];
  junctions: { x: number; y: number }[];
  dividers?: number[];
}

function LogicDiagramSvg({ report }: { report: CircuitAnalysisReport }) {
  const [layout, setLayout] = useState<ElkRenderLayout | null>(null);
  const isEmpty =
    report.gates.length === 0 && report.inputs.length === 0 && report.outputs.length === 0;

  useEffect(() => {
    if (isEmpty) return;

    let cancelled = false;
    const nodeMeta = new Map<
      string,
      {
        kind: 'IN' | 'IN_GROUP' | 'OUT' | 'GATE';
        label: string;
        groupIndex?: number;
        groupInputs?: { label: string; portY: number }[];
        gate?: AnalyzedGateNode;
      }
    >();

    const children: ElkNode[] = [];
    const inputGroups = report.truthTable.inputGroups;
    const useGroupedInputs = inputGroups.length >= 2;
    const inPortRemap = new Map<string, { nodeId: string; portId: string }>();

    if (useGroupedInputs) {
      const inpByLabel = new Map(report.inputs.map((i) => [i.label, i]));
      const nonSwitchInputs = report.inputs.filter(
        (i) => !inputGroups.some((grp) => grp.includes(i.label))
      );

      inputGroups.forEach((grp, gIdx) => {
        const grpNodeId = `INGRP:${gIdx}`;
        const headerH = 18;
        const rowH = 30;
        const w = 70;
        const h = headerH + grp.length * rowH + 6;
        const groupInputs: { label: string; portY: number }[] = [];
        const ports = grp.map((lbl, idx) => {
          const portY = headerH + idx * rowH + 14;
          groupInputs.push({ label: lbl, portY });
          const inp = inpByLabel.get(lbl);
          const portId = `${grpNodeId}:out:${lbl}`;
          if (inp) {
            inPortRemap.set(`IN:${inp.nodeId}:out:0`, { nodeId: grpNodeId, portId });
          }
          return {
            id: portId,
            width: 0,
            height: 0,
            x: w,
            y: portY,
            layoutOptions: {
              'elk.port.side': 'EAST',
              'elk.port.index': String(idx),
            },
          };
        });

        nodeMeta.set(grpNodeId, {
          kind: 'IN_GROUP',
          label: `GROUP ${gIdx + 1}`,
          groupIndex: gIdx,
          groupInputs,
        });
        children.push({
          id: grpNodeId,
          width: w,
          height: h,
          layoutOptions: {
            'elk.layered.layering.layerConstraint': 'FIRST',
            'elk.portConstraints': 'FIXED_POS',
          },
          ports,
        });
      });

      for (const inp of nonSwitchInputs) {
        const id = `IN:${inp.nodeId}`;
        nodeMeta.set(id, { kind: 'IN', label: inp.label });
        children.push({
          id,
          width: 52,
          height: 24,
          layoutOptions: {
            'elk.layered.layering.layerConstraint': 'FIRST',
            'elk.portConstraints': 'FIXED_POS',
          },
          ports: [
            {
              id: `${id}:out:0`,
              width: 0,
              height: 0,
              x: 52,
              y: 12,
              layoutOptions: { 'elk.port.side': 'EAST' },
            },
          ],
        });
      }
    } else {
      for (const inp of report.inputs) {
        const id = `IN:${inp.nodeId}`;
        nodeMeta.set(id, { kind: 'IN', label: inp.label });
        children.push({
          id,
          width: 52,
          height: 24,
          layoutOptions: {
            'elk.layered.layering.layerConstraint': 'FIRST',
            'elk.portConstraints': 'FIXED_POS',
          },
          ports: [
            {
              id: `${id}:out:0`,
              width: 0,
              height: 0,
              x: 52,
              y: 12,
              layoutOptions: { 'elk.port.side': 'EAST' },
            },
          ],
        });
      }
    }

    for (const g of report.gates) {
      const w = g.kind === 'BLOCK' ? 92 : g.kind === 'NOT' ? 46 : 58;
      const h =
        g.kind === 'NOT'
          ? 28
          : Math.max(36, Math.max(g.inputPins.length, g.outputPins.length) * 14 + 12);
      nodeMeta.set(g.id, { kind: 'GATE', label: g.subLabel, gate: g });

      const inPorts = g.inputPins.map((_, idx) => ({
        id: `${g.id}:in:${idx}`,
        width: 0,
        height: 0,
        layoutOptions: {
          'elk.port.side': 'WEST',
          'elk.port.index': String(idx),
        },
      }));
      const outPorts = g.outputPins.map((_, idx) => ({
        id: `${g.id}:out:${idx}`,
        width: 0,
        height: 0,
        layoutOptions: {
          'elk.port.side': 'EAST',
          'elk.port.index': String(idx),
        },
      }));

      children.push({
        id: g.id,
        width: w,
        height: h,
        layoutOptions: {
          'elk.portConstraints': g.kind === 'BLOCK' ? 'FIXED_ORDER' : 'FIXED_SIDE',
        },
        ports: [...inPorts, ...outPorts],
      });
    }

    for (const out of report.outputs) {
      const id = `OUT:${out.nodeId}`;
      nodeMeta.set(id, { kind: 'OUT', label: out.label });
      children.push({
        id,
        width: 52,
        height: 24,
        layoutOptions: {
          'elk.layered.layering.layerConstraint': 'LAST',
          'elk.portConstraints': 'FIXED_POS',
        },
        ports: [
          {
            id: `${id}:in:0`,
            width: 0,
            height: 0,
            x: 0,
            y: 12,
            layoutOptions: { 'elk.port.side': 'WEST' },
          },
        ],
      });
    }

    const edges: ElkExtendedEdge[] = report.edges.map((e, idx) => {
      const rawSource = `${e.fromId}:out:${e.fromPinIndex}`;
      const mapped = inPortRemap.get(rawSource);
      return {
        id: `e:${idx}`,
        sources: [mapped ? mapped.portId : rawSource],
        targets: [`${e.toId}:in:${e.toPinIndex}`],
      };
    });

    // Map each port ID back to its parent node ID so we can detect disjoint sub-circuits
    const portToNode = new Map<string, string>();
    for (const ch of children) {
      for (const p of ch.ports ?? []) {
        portToNode.set(p.id, ch.id);
      }
    }

    const parent = new Map<string, string>();
    const find = (id: string): string => {
      if (!parent.has(id)) parent.set(id, id);
      let root = id;
      while (parent.get(root) !== root) root = parent.get(root)!;
      let cur = id;
      while (cur !== root) {
        const next = parent.get(cur)!;
        parent.set(cur, root);
        cur = next;
      }
      return root;
    };
    const union = (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    };

    for (const ch of children) find(ch.id);
    for (const e of edges) {
      const srcNode = portToNode.get(e.sources[0]);
      const dstNode = portToNode.get(e.targets[0]);
      if (srcNode && dstNode) union(srcNode, dstNode);
    }

    const compBuckets = new Map<string, { children: ElkNode[]; edges: ElkExtendedEdge[] }>();
    for (const ch of children) {
      const r = find(ch.id);
      if (!compBuckets.has(r)) compBuckets.set(r, { children: [], edges: [] });
      compBuckets.get(r)!.children.push(ch);
    }
    for (const e of edges) {
      const srcNode = portToNode.get(e.sources[0]);
      const r = srcNode ? find(srcNode) : find(portToNode.get(e.targets[0])!);
      compBuckets.get(r)?.edges.push(e);
    }

    const components = Array.from(compBuckets.values()).sort((a, b) => {
      const getOrder = (c: { children: ElkNode[] }) => {
        const grp = c.children.find((n) => n.id.startsWith('INGRP:'));
        if (grp) return Number(grp.id.split(':')[1]);
        const labels = c.children.map((n) => nodeMeta.get(n.id)?.label ?? n.id).sort();
        return 100 + labels[0].charCodeAt(0);
      };
      return getOrder(a) - getOrder(b);
    });

    const layoutOptions: Record<string, string> = {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.mergeEdges': 'true',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.nodePlacement.favorStraightEdges': 'true',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      ...(useGroupedInputs
        ? {
            'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
            'elk.layered.crossingMinimization.forceNodeModelOrder': 'true',
          }
        : {}),
      'elk.spacing.nodeNode': '16',
      'elk.layered.spacing.nodeNodeBetweenLayers': '48',
      'elk.spacing.edgeNode': '14',
      'elk.layered.spacing.edgeNodeBetweenLayers': '16',
      'elk.spacing.edgeEdge': '8',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '10',
      'elk.padding': '[top=10,left=10,bottom=10,right=10]',
    };

    void Promise.all(
      components.map((comp, idx) => {
        const compGraph: ElkNode = {
          id: `comp-${idx}`,
          layoutOptions,
          children: comp.children,
          edges: comp.edges,
        };
        return elkInstance.layout(compGraph);
      })
    ).then((results) => {
      if (cancelled) return;

      const compGap = 44;
      const maxH = Math.max(...results.map((r) => r.height ?? 100), 80);
      const nodes: ElkRenderNode[] = [];
      const paths: string[] = [];
      const junctions: { x: number; y: number }[] = [];
      const dividers: number[] = [];

      let cursorX = 0;
      results.forEach((res, rIdx) => {
        const compW = res.width ?? 200;
        const compH = res.height ?? 100;
        const offsetX = cursorX;
        const offsetY = (maxH - compH) / 2;

        if (rIdx > 0) {
          dividers.push(cursorX - compGap / 2);
        }

        for (const n of res.children ?? []) {
          const meta = nodeMeta.get(n.id)!;
          const inPortOffsets = (n.ports ?? [])
            .filter((p) => p.id.includes(':in:'))
            .map((p) => {
              const idx = Number(p.id.split(':in:')[1]);
              const pin = meta.gate?.inputPins[idx]?.pin;
              return { x: p.x ?? 0, y: p.y ?? 0, pin };
            });
          const outPortOffsets = (n.ports ?? [])
            .filter((p) => p.id.includes(':out:'))
            .map((p) => {
              const idx = Number(p.id.split(':out:')[1]);
              const pin = meta.gate?.outputPins[idx]?.pin;
              return { x: p.x ?? 0, y: p.y ?? 0, pin };
            });
          nodes.push({
            id: n.id,
            kind: meta.kind,
            label: meta.label,
            groupIndex: meta.groupIndex,
            groupInputs: meta.groupInputs,
            gate: meta.gate,
            x: (n.x ?? 0) + offsetX,
            y: (n.y ?? 0) + offsetY,
            w: n.width ?? 52,
            h: n.height ?? 24,
            inPortOffsets,
            outPortOffsets,
          });
        }

        for (const e of res.edges ?? []) {
          for (const sec of e.sections ?? []) {
            const pts = [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint];
            const d = pts
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x + offsetX} ${p.y + offsetY}`)
              .join(' ');
            paths.push(d);
          }
          for (const jp of e.junctionPoints ?? []) {
            junctions.push({ x: jp.x + offsetX, y: jp.y + offsetY });
          }
        }

        cursorX += compW + compGap;
      });

      const totalW = Math.max(240, cursorX - compGap);
      setLayout({
        svgW: totalW,
        svgH: maxH,
        nodes,
        paths,
        junctions,
        dividers,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [report, isEmpty]);

  if (isEmpty) {
    return (
      <div className="a4-empty-note">
        No active gates or wired inputs/outputs detected on the breadboards yet.
      </div>
    );
  }

  if (!layout) {
    return <div className="a4-empty-note">Routing logic diagram...</div>;
  }

  return (
    <svg
      className="a4-logic-svg"
      viewBox={`0 0 ${layout.svgW} ${layout.svgH}`}
      preserveAspectRatio="xMidYMid meet"
    >
      {/* Subtle divider between disjoint sub-circuits */}
      {layout.dividers?.map((dx, idx) => (
        <line
          key={`div-${idx}`}
          x1={dx}
          y1={8}
          x2={dx}
          y2={layout.svgH - 8}
          stroke="#cbd5e1"
          strokeWidth={1}
          strokeDasharray="4 4"
        />
      ))}

      {/* Orthogonal ELK Signal Connections */}
      {layout.paths.map((d, idx) => (
        <path
          key={idx}
          d={d}
          fill="none"
          stroke="#1e293b"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      ))}

      {/* Pin Lead Stubs & Pin Numbers */}
      {layout.nodes
        .filter((n) => n.kind === 'GATE' && n.gate)
        .map((n) => (
          <g key={`stubs-${n.id}`}>
            {n.inPortOffsets.map((po, idx) => (
              <g key={`in-${idx}`}>
                <line
                  x1={n.x - 0.5}
                  y1={n.y + po.y}
                  x2={n.x + (n.gate?.kind === 'XOR' ? 12 : 8)}
                  y2={n.y + po.y}
                  stroke="#1e293b"
                  strokeWidth={1.5}
                />
                {po.pin !== undefined && (
                  <text
                    x={n.x - 3}
                    y={n.y + po.y - 2.5}
                    textAnchor="end"
                    fontSize={7.5}
                    fontWeight={600}
                    fontFamily="JetBrains Mono, var(--font-mono), monospace"
                    fill="#475569"
                  >
                    {po.pin}
                  </text>
                )}
              </g>
            ))}
            {n.outPortOffsets.map((po, idx) => (
              <g key={`out-${idx}`}>
                <line
                  x1={n.x + n.w - 6}
                  y1={n.y + po.y}
                  x2={n.x + n.w + 0.5}
                  y2={n.y + po.y}
                  stroke="#1e293b"
                  strokeWidth={1.5}
                />
                {po.pin !== undefined && (
                  <text
                    x={n.x + n.w + 3}
                    y={n.y + po.y - 2.5}
                    textAnchor="start"
                    fontSize={7.5}
                    fontWeight={600}
                    fontFamily="JetBrains Mono, var(--font-mono), monospace"
                    fill="#475569"
                  >
                    {po.pin}
                  </text>
                )}
              </g>
            ))}
          </g>
        ))}

      {/* Junction Dots */}
      {layout.junctions.map((pt, idx) => (
        <circle key={idx} cx={pt.x} cy={pt.y} r={2.5} fill="#0f172a" />
      ))}

      {/* Nodes: Inputs, Input Groups, Logic Gates, Outputs */}
      {layout.nodes.map((n) => {
        if (n.kind === 'IN_GROUP' && n.groupInputs) {
          const groupPalettes = [
            { bg: '#f8fafc', fill: '#e0f2fe', stroke: '#0284c7', text: '#0c4a6e' },
            { bg: '#f8fafc', fill: '#ede9fe', stroke: '#7c3aed', text: '#4c1d95' },
            { bg: '#f8fafc', fill: '#fef3c7', stroke: '#d97706', text: '#78350f' },
            { bg: '#f8fafc', fill: '#ccfbf1', stroke: '#0d9488', text: '#134e4a' },
          ];
          const pal = groupPalettes[(n.groupIndex ?? 0) % groupPalettes.length];

          return (
            <g key={n.id}>
              <rect
                x={n.x}
                y={n.y}
                width={n.w}
                height={n.h}
                rx={6}
                fill={pal.bg}
                stroke={pal.stroke}
                strokeWidth={1}
                strokeDasharray="3 2"
              />
              <text
                x={n.x + n.w / 2}
                y={n.y + 12}
                textAnchor="middle"
                fontSize={8}
                fontWeight={700}
                fontFamily="var(--font-mono)"
                fill={pal.text}
              >
                {n.label}
              </text>
              {n.groupInputs.map((gi) => (
                <g key={gi.label}>
                  <rect
                    x={n.x + 9}
                    y={n.y + gi.portY - 11}
                    width={52}
                    height={22}
                    rx={4}
                    fill={pal.fill}
                    stroke={pal.stroke}
                    strokeWidth={1.1}
                  />
                  <line
                    x1={n.x + 61}
                    y1={n.y + gi.portY}
                    x2={n.x + n.w}
                    y2={n.y + gi.portY}
                    stroke="#1e293b"
                    strokeWidth={1.5}
                  />
                  <text
                    x={n.x + 35}
                    y={n.y + gi.portY + 4}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fontFamily="var(--font-mono)"
                    fill={pal.text}
                  >
                    {gi.label}
                  </text>
                </g>
              ))}
            </g>
          );
        }

        if (n.kind === 'IN') {
          const groupIdx = report.truthTable.inputGroups.findIndex((grp) =>
            grp.includes(n.label)
          );
          const groupPalettes = [
            { fill: '#e0f2fe', stroke: '#0284c7', text: '#0c4a6e' },
            { fill: '#ede9fe', stroke: '#7c3aed', text: '#4c1d95' },
            { fill: '#fef3c7', stroke: '#d97706', text: '#78350f' },
            { fill: '#ccfbf1', stroke: '#0d9488', text: '#134e4a' },
          ];
          const pal =
            groupIdx >= 0
              ? groupPalettes[groupIdx % groupPalettes.length]
              : groupPalettes[0];
          return (
            <g key={n.id}>
              <rect
                x={n.x}
                y={n.y}
                width={n.w}
                height={n.h}
                rx={4}
                fill={pal.fill}
                stroke={pal.stroke}
                strokeWidth={1.1}
              />
              <text
                x={n.x + n.w / 2}
                y={n.y + n.h / 2 + 4}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fontFamily="var(--font-mono)"
                fill={pal.text}
              >
                {n.label}
              </text>
            </g>
          );
        }

        if (n.kind === 'OUT') {
          return (
            <g key={n.id}>
              <rect
                x={n.x}
                y={n.y}
                width={n.w}
                height={n.h}
                rx={4}
                fill="#dcfce7"
                stroke="#16a34a"
                strokeWidth={1.1}
              />
              <text
                x={n.x + n.w / 2}
                y={n.y + n.h / 2 + 4}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fontFamily="var(--font-mono)"
                fill="#14532d"
              >
                {n.label}
              </text>
            </g>
          );
        }

        const gate = n.gate!;
        const cx = n.x + n.w / 2;
        const cy = n.y + n.h / 2;
        return (
          <g key={n.id}>
            <LogicGateShape gate={gate} x={n.x} y={n.y} w={n.w} h={n.h} />
            {gate.kind === 'BLOCK' && (
              <text
                x={cx}
                y={cy + 3.5}
                textAnchor="middle"
                fontSize={9}
                fontWeight={800}
                fontFamily="var(--font-mono)"
                fill="#1e3a8a"
              >
                {gate.subLabel}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function formatMathVar(name: string): React.ReactNode {
  const m = /^([A-Za-z]+)(\d+)$/.exec(name);
  if (!m) return name;
  return (
    <>
      {m[1]}
      <sub>{m[2]}</sub>
    </>
  );
}

function SopExpressionMath({ expr }: { expr: BooleanExpressionResult }) {
  if (expr.constantValue !== null) {
    return <span className="a4-bool-math">{expr.constantValue}</span>;
  }
  if (expr.sopTerms.length === 0) {
    return <span className="a4-bool-math">{expr.simplifiedSop}</span>;
  }
  return (
    <span className="a4-bool-math">
      {expr.sopTerms.map((term, tIdx) => (
        <React.Fragment key={tIdx}>
          {tIdx > 0 && <span className="a4-bool-op"> + </span>}
          <span className="a4-bool-term">
            {term.map((lit, lIdx) => (
              <span
                key={lIdx}
                className={lit.negated ? 'a4-bool-bar' : 'a4-bool-lit'}
              >
                {formatMathVar(lit.label)}
              </span>
            ))}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

function SymbolicExpressionMath({ text }: { text: string }) {
  // Tokenize S0', (A · B)', +, ⊕, ·, identifiers with digits
  const tokens = text.split(/([A-Za-z]+\d*'|'|\s*[+⊕·]\s*|[()])/g).filter(Boolean);
  return (
    <span className="a4-bool-math">
      {tokens.map((tok, i) => {
        if (tok.endsWith("'") && tok.length > 1) {
          const base = tok.slice(0, -1);
          return (
            <span key={i} className="a4-bool-bar">
              {formatMathVar(base)}
            </span>
          );
        }
        if (tok === "'") {
          return (
            <sup key={i} className="a4-bool-prime">
              &prime;
            </sup>
          );
        }
        if (/^[A-Za-z]+\d+$/.test(tok)) {
          return <span key={i}>{formatMathVar(tok)}</span>;
        }
        if (tok.trim() === '·') {
          return (
            <span key={i} className="a4-bool-dot">
              &thinsp;&middot;&thinsp;
            </span>
          );
        }
        return <span key={i}>{tok}</span>;
      })}
    </span>
  );
}

type MiniGateKind = 'AND' | 'NAND' | 'OR' | 'NOR' | 'XOR' | 'NOT';

interface DipGateSpec {
  kind: MiniGateKind;
  inPins: number[];
  outPin: number;
  cx: number;
  cy: number;
  dir: 'right' | 'left';
}

function getDipInternalGates(
  icId: string,
  _bodyX: number,
  bodyY: number,
  bodyH: number,
  pinX: (p: number) => number
): DipGateSpec[] | null {
  const topY = bodyY + 42;
  const botY = bodyY + bodyH - 42;
  const midY = bodyY + bodyH / 2;

  switch (icId) {
    case '7400':
    case '7408':
    case '7432':
    case '7486': {
      const kind: MiniGateKind =
        icId === '7400' ? 'NAND' : icId === '7408' ? 'AND' : icId === '7432' ? 'OR' : 'XOR';
      // Place each gate cleanly between its rightmost input pin and its output pin
      return [
        { kind, inPins: [1, 2], outPin: 3, cx: (pinX(2) + pinX(3)) / 2, cy: botY, dir: 'right' },
        { kind, inPins: [4, 5], outPin: 6, cx: (pinX(5) + pinX(6)) / 2, cy: botY, dir: 'right' },
        { kind, inPins: [13, 12], outPin: 11, cx: (pinX(12) + pinX(11)) / 2, cy: topY, dir: 'right' },
        { kind, inPins: [10, 9], outPin: 8, cx: (pinX(9) + pinX(8)) / 2, cy: topY, dir: 'right' },
      ];
    }
    case '7402':
      return [
        { kind: 'NOR', inPins: [3, 2], outPin: 1, cx: (pinX(1) + pinX(2)) / 2, cy: botY, dir: 'left' },
        { kind: 'NOR', inPins: [6, 5], outPin: 4, cx: (pinX(4) + pinX(5)) / 2, cy: botY, dir: 'left' },
        { kind: 'NOR', inPins: [11, 12], outPin: 13, cx: (pinX(13) + pinX(12)) / 2, cy: topY, dir: 'left' },
        { kind: 'NOR', inPins: [8, 9], outPin: 10, cx: (pinX(10) + pinX(9)) / 2, cy: topY, dir: 'left' },
      ];
    case '7404':
      return [
        { kind: 'NOT', inPins: [1], outPin: 2, cx: (pinX(1) + pinX(2)) / 2, cy: botY + 8, dir: 'right' },
        { kind: 'NOT', inPins: [3], outPin: 4, cx: (pinX(3) + pinX(4)) / 2, cy: botY + 8, dir: 'right' },
        { kind: 'NOT', inPins: [5], outPin: 6, cx: (pinX(5) + pinX(6)) / 2, cy: botY + 8, dir: 'right' },
        { kind: 'NOT', inPins: [13], outPin: 12, cx: (pinX(13) + pinX(12)) / 2, cy: topY - 8, dir: 'right' },
        { kind: 'NOT', inPins: [11], outPin: 10, cx: (pinX(11) + pinX(10)) / 2, cy: topY - 8, dir: 'right' },
        { kind: 'NOT', inPins: [9], outPin: 8, cx: (pinX(9) + pinX(8)) / 2, cy: topY - 8, dir: 'right' },
      ];
    case '7410':
    case '7411':
    case '7427': {
      const kind: MiniGateKind = icId === '7410' ? 'NAND' : icId === '7411' ? 'AND' : 'NOR';
      // Place each 3-input gate to the RIGHT of all its input pins and LEFT of its output pin
      return [
        { kind, inPins: [13, 1, 2], outPin: 12, cx: (pinX(2) + pinX(3)) / 2, cy: midY, dir: 'right' },
        { kind, inPins: [3, 4, 5], outPin: 6, cx: (pinX(5) + pinX(6)) / 2, cy: botY - 2, dir: 'right' },
        { kind, inPins: [11, 10, 9], outPin: 8, cx: (pinX(9) + pinX(8)) / 2, cy: topY + 2, dir: 'right' },
      ];
    }
    case '7420':
    case '7421': {
      const kind: MiniGateKind = icId === '7420' ? 'NAND' : 'AND';
      return [
        { kind, inPins: [1, 2, 4, 5], outPin: 6, cx: (pinX(5) + pinX(6)) / 2, cy: botY - 2, dir: 'right' },
        { kind, inPins: [13, 12, 10, 9], outPin: 8, cx: (pinX(9) + pinX(8)) / 2, cy: topY + 2, dir: 'right' },
      ];
    }
    default:
      return null;
  }
}

function MiniDipGate({
  kind,
  cx,
  cy,
  dir,
  w,
  h,
}: {
  kind: MiniGateKind;
  cx: number;
  cy: number;
  dir: 'right' | 'left';
  w: number;
  h: number;
}) {
  const stroke = '#0f172a';
  const fill = '#ffffff';
  const hw = w / 2;
  const hh = h / 2;
  const transform = dir === 'left' ? `translate(${cx}, ${cy}) scale(-1, 1)` : `translate(${cx}, ${cy})`;

  if (kind === 'NOT') {
    return (
      <g transform={transform}>
        <polygon points={`${-hw},${-hh + 1} ${hw - 5},0 ${-hw},${hh - 1}`} fill={fill} stroke={stroke} strokeWidth={1.3} />
        <circle cx={hw - 2.5} cy={0} r={2.5} fill={fill} stroke={stroke} strokeWidth={1.3} />
      </g>
    );
  }

  if (kind === 'AND' || kind === 'NAND') {
    const bubble = kind === 'NAND';
    const r = hh;
    const bodyRight = bubble ? hw - 5 : hw;
    const arcX = bodyRight - r;
    const d = `M ${-hw} ${-hh} L ${arcX} ${-hh} A ${r} ${r} 0 0 1 ${arcX} ${hh} L ${-hw} ${hh} Z`;
    return (
      <g transform={transform}>
        <path d={d} fill={fill} stroke={stroke} strokeWidth={1.3} />
        {bubble && <circle cx={bodyRight + 2.6} cy={0} r={2.5} fill={fill} stroke={stroke} strokeWidth={1.3} />}
      </g>
    );
  }

  const bubble = kind === 'NOR';
  const xor = kind === 'XOR';
  const leftX = xor ? -hw + 4 : -hw;
  const rightX = bubble ? hw - 5 : hw;
  const d = `M ${leftX} ${-hh} Q ${leftX + (rightX - leftX) * 0.55} ${-hh} ${rightX} 0 Q ${leftX + (rightX - leftX) * 0.55} ${hh} ${leftX} ${hh} Q ${leftX + 6} 0 ${leftX} ${-hh} Z`;
  return (
    <g transform={transform}>
      {xor && (
        <path d={`M ${-hw} ${-hh} Q ${-hw + 6} 0 ${-hw} ${hh}`} fill="none" stroke={stroke} strokeWidth={1.3} />
      )}
      <path d={d} fill={fill} stroke={stroke} strokeWidth={1.3} />
      {bubble && <circle cx={rightX + 2.6} cy={0} r={2.5} fill={fill} stroke={stroke} strokeWidth={1.3} />}
    </g>
  );
}

function IcDipPinoutSvg({ ic }: { ic: IcDefinition }) {
  const half = ic.pinCount / 2;
  const pinPitch = 44;
  const boxW = 20;
  const boxH = 15;
  const bodyW = half * pinPitch + 26;
  const bodyH = 120;
  const bodyX = 16;
  const bodyY = 28;
  const svgW = bodyX * 2 + bodyW;
  const svgH = bodyY * 2 + bodyH;
  const pinMap = new Map(ic.pins.map((p) => [p.pin, p]));

  const pinCenterX = (pinNum: number) => {
    const col = pinNum <= half ? pinNum - 1 : ic.pinCount - pinNum;
    return bodyX + 13 + col * pinPitch + pinPitch / 2;
  };
  const isTopPin = (pinNum: number) => pinNum > half;
  const pinEdgeY = (pinNum: number) => (isTopPin(pinNum) ? bodyY : bodyY + bodyH);

  const internalGates = getDipInternalGates(ic.id, bodyX, bodyY, bodyH, pinCenterX);

  return (
    <svg
      className="a4-dip-svg"
      viewBox={`0 0 ${svgW} ${svgH}`}
      preserveAspectRatio="xMidYMid meet"
    >
      {/* DIP Package Body */}
      <rect
        x={bodyX}
        y={bodyY}
        width={bodyW}
        height={bodyH}
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth={1.5}
      />
      {/* Semicircular Orientation Notch on Left */}
      <path
        d={`M ${bodyX} ${bodyY + bodyH / 2 - 9} A 9 9 0 0 1 ${bodyX} ${bodyY + bodyH / 2 + 9}`}
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth={1.4}
      />

      {/* Internal Logic Gate Symbols & Clean Right-Angle Pin Traces */}
      {internalGates ? (
        <g>
          {internalGates.map((g, gIdx) => {
            const w = g.kind === 'NOT' ? 20 : g.inPins.length >= 3 ? 26 : 24;
            const h = g.kind === 'NOT' ? 14 : g.inPins.length >= 4 ? 24 : g.inPins.length === 3 ? 20 : 18;
            const inEdgeX = g.dir === 'right' ? g.cx - w / 2 : g.cx + w / 2;
            const outEdgeX = g.dir === 'right' ? g.cx + w / 2 : g.cx - w / 2;
            const outPx = pinCenterX(g.outPin);
            const outPy = pinEdgeY(g.outPin);

            return (
              <g key={`gate-${gIdx}`}>
                {/* Input Traces: single clean L-bend (pin vertical -> gate input horizontal) */}
                {g.inPins.map((inPin, iIdx) => {
                  const px = pinCenterX(inPin);
                  const py = pinEdgeY(inPin);
                  const inY = g.cy - h / 2 + ((iIdx + 1) * h) / (g.inPins.length + 1);
                  const targetX = inEdgeX + (g.kind === 'OR' || g.kind === 'NOR' || g.kind === 'XOR' ? (g.dir === 'right' ? 3 : -3) : 0);
                  return (
                    <path
                      key={`in-${inPin}`}
                      d={`M ${px} ${py} L ${px} ${inY} L ${targetX} ${inY}`}
                      fill="none"
                      stroke="#1e293b"
                      strokeWidth={1.15}
                      strokeLinejoin="round"
                    />
                  );
                })}
                {/* Output Trace: single clean L-bend (gate output horizontal -> pin vertical) */}
                <path
                  d={`M ${outEdgeX} ${g.cy} L ${outPx} ${g.cy} L ${outPx} ${outPy}`}
                  fill="none"
                  stroke="#1e293b"
                  strokeWidth={1.15}
                  strokeLinejoin="round"
                />
                <MiniDipGate kind={g.kind} cx={g.cx} cy={g.cy} dir={g.dir} w={w} h={h} />
              </g>
            );
          })}
        </g>
      ) : (
        <text
          x={bodyX + bodyW / 2}
          y={bodyY + bodyH / 2 + 4}
          textAnchor="middle"
          fontSize={12}
          fontWeight={700}
          fontFamily="var(--font-mono)"
          fill="#0f172a"
        >
          {ic.name} (DIP-{ic.pinCount})
        </text>
      )}

      {/* Top Row Pin Boxes (pinCount .. half + 1) */}
      {Array.from({ length: half }, (_, i) => {
        const pinNum = ic.pinCount - i;
        const pin = pinMap.get(pinNum);
        const px = pinCenterX(pinNum);
        const showLabel = !internalGates || pin?.direction === 'VCC' || pin?.direction === 'GND';
        return (
          <g key={`top-${pinNum}`}>
            <rect
              x={px - boxW / 2}
              y={bodyY - boxH}
              width={boxW}
              height={boxH}
              fill="#ffffff"
              stroke="#0f172a"
              strokeWidth={1.3}
            />
            <text
              x={px}
              y={bodyY - 4}
              textAnchor="middle"
              fontSize={9}
              fontWeight={600}
              fontFamily="var(--font-mono)"
              fill="#0f172a"
            >
              {pinNum}
            </text>
            {showLabel && pin?.name && (
              <text
                x={px}
                y={bodyY - boxH - 4}
                textAnchor="middle"
                fontSize={8.5}
                fontWeight={700}
                fontFamily="var(--font-mono)"
                fill={pin.direction === 'VCC' ? '#b91c1c' : '#334155'}
              >
                {pin.name === 'VCC' ? 'Vcc' : pin.name}
              </text>
            )}
          </g>
        );
      })}

      {/* Bottom Row Pin Boxes (1 .. half) */}
      {Array.from({ length: half }, (_, i) => {
        const pinNum = i + 1;
        const pin = pinMap.get(pinNum);
        const px = pinCenterX(pinNum);
        const showLabel = !internalGates || pin?.direction === 'VCC' || pin?.direction === 'GND';
        return (
          <g key={`bot-${pinNum}`}>
            <rect
              x={px - boxW / 2}
              y={bodyY + bodyH}
              width={boxW}
              height={boxH}
              fill="#ffffff"
              stroke="#0f172a"
              strokeWidth={1.3}
            />
            <text
              x={px}
              y={bodyY + bodyH + 11}
              textAnchor="middle"
              fontSize={9}
              fontWeight={600}
              fontFamily="var(--font-mono)"
              fill="#0f172a"
            >
              {pinNum}
            </text>
            {showLabel && pin?.name && (
              <text
                x={px}
                y={bodyY + bodyH + boxH + 11}
                textAnchor="middle"
                fontSize={8.5}
                fontWeight={700}
                fontFamily="var(--font-mono)"
                fill="#334155"
              >
                {pin.name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export const CircuitAnalysisModal: React.FC<CircuitAnalysisModalProps> = ({
  isOpen,
  onClose,
  placedIcs,
  wires,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const report = useMemo(
    () => (isOpen ? analyzeDigitalCircuit(placedIcs, wires) : null),
    [isOpen, placedIcs, wires]
  );

  if (!isOpen || !report) return null;

  const ttHeightRows = report.truthTable.subTables
    ? Math.max(...report.truthTable.subTables.map((st) => st.rows.length), 0)
    : report.truthTable.rows.length;
  const isCompactReport =
    report.requiredIcs.length > 0 &&
    report.requiredIcs.length <= 4 &&
    ttHeightRows <= 8 &&
    report.expressions.length <= 4 &&
    report.gates.length <= 8;

  const renderIcPinoutsSection = () => (
    <section className="a4-section">
      <div className="a4-section-head">
        <span className="a4-section-num">04</span>
        <h3 className="a4-section-title">Required ICs &amp; Pinouts</h3>
      </div>
      <div className="a4-ic-summary-list">
        {report.requiredIcs.map((req) => (
          <div key={req.icId} className="a4-ic-summary-pill">
            <span className="a4-ic-qty">{req.quantity}&times;</span>
            <span className="a4-ic-part">{req.ic.name}</span>
            <span className="a4-ic-desc">{req.purpose}</span>
          </div>
        ))}
      </div>
      <div className="a4-ic-pinout-grid">
        {report.requiredIcs.map((req) => (
          <div key={req.icId} className="a4-ic-card">
            <div className="a4-ic-card-head">
              <div className="a4-ic-card-title">
                <strong>{req.ic.name}</strong>
                <span className="a4-ic-card-sub">{req.ic.title}</span>
              </div>
              <span className="a4-ic-card-badge">
                {req.quantity}&times; &middot; DIP-{req.ic.pinCount}
              </span>
            </div>
            <IcDipPinoutSvg ic={req.ic} />
          </div>
        ))}
      </div>
    </section>
  );

  return createPortal(
    <div className="hw-modal-backdrop a4-modal-backdrop" onMouseDown={onClose}>
      <div
        className="hw-modal-chassis a4-modal-shell a4-flat-shell"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Digital Circuit Analysis Report"
      >
        <div className="a4-flat-header a4-no-print">
          <div>
            <div className="a4-flat-kicker">Lab Report</div>
            <h2 className="a4-flat-title">Circuit Analysis</h2>
          </div>
          <div className="a4-flat-actions">
            <button
              type="button"
              className="a4-flat-btn a4-flat-btn-primary"
              onClick={() => window.print()}
            >
              Print / PDF
            </button>
            <button
              type="button"
              className="a4-flat-btn"
              onClick={onClose}
              aria-label="Close analysis"
            >
              Close
            </button>
          </div>
        </div>

        <div className="a4-preview-scroll">
          <div className="a4-pages-stack">
            {/* Page 1: Header, Schematic, Boolean Expressions, Truth Table (plus 04 when compact) */}
            <div className={`a4-print-sheet ${isCompactReport ? 'a4-compact-mode' : ''}`}>
              <header className="a4-sheet-header">
                <div>
                  <div className="a4-uni">
                    UIT &middot; Digital Electronics Laboratory
                  </div>
                  <h1 className="a4-title">Circuit Analysis Report</h1>
                  <p className="a4-subtitle">
                    {report.inputs.length}-input, {report.outputs.length}-output{' '}
                    {report.truthTable.hasSequential ? 'sequential' : 'combinational'} logic design
                  </p>
                </div>
                <div className="a4-meta">
                  <div className="a4-meta-row">
                    <span>Date</span>
                    <strong>{report.generatedAt}</strong>
                  </div>
                  <div className="a4-meta-row">
                    <span>Type</span>
                    <strong>
                      {report.truthTable.hasSequential ? 'Sequential' : 'Combinational'}
                    </strong>
                  </div>
                  <div className="a4-meta-row">
                    <span>BOM</span>
                    <strong>
                      {report.requiredIcs.reduce((s, r) => s + r.quantity, 0)} IC(s) &middot;{' '}
                      {report.inputs.length} IN / {report.outputs.length} OUT
                    </strong>
                  </div>
                </div>
              </header>

              <div className="a4-sheet-body">
              {/* 01. Logic Gate Schematic */}
              <section className="a4-section">
                <div className="a4-section-head">
                  <span className="a4-section-num">01</span>
                  <h3 className="a4-section-title">Logic Gate Schematic</h3>
                </div>
                <div className="a4-diagram-box">
                  <LogicDiagramSvg report={report} />
                </div>
              </section>

              {/* 02. Boolean Expressions */}
              <section className="a4-section">
                <div className="a4-section-head">
                  <span className="a4-section-num">02</span>
                  <h3 className="a4-section-title">Boolean Expressions</h3>
                </div>
              {report.expressions.length === 0 ? (
                <div className="a4-empty-note">
                  Connect at least one Output LED (L0–L13) to derive Boolean expressions.
                </div>
              ) : (
                <div className="a4-table-wrap">
                  <table className="a4-table">
                    <thead>
                      <tr>
                        <th style={{ width: 68 }}>Output</th>
                        <th>Gate-Level Expression</th>
                        <th>Simplified SOP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.expressions.map((ex) => (
                        <tr key={ex.nodeId}>
                          <td className="a4-mono-bold">{formatMathVar(ex.outputLabel)}</td>
                          <td>
                            <SymbolicExpressionMath text={ex.symbolicExpr} />
                          </td>
                          <td className="a4-sop-cell">
                            {formatMathVar(ex.outputLabel)} = <SopExpressionMath expr={ex} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* 03. Truth Table */}
            <section className="a4-section">
              <div className="a4-section-head">
                <span className="a4-section-num">03</span>
                <h3 className="a4-section-title">Truth Table</h3>
              </div>
              {report.truthTable.subTables && report.truthTable.subTables.length >= 2 ? (
                <>
                <div className="a4-tt-split-grid">
                  {report.truthTable.subTables.map((st, sIdx) => (
                    <div key={sIdx} className="a4-tt-sub-card">
                      <div className="a4-table-wrap">
                        <table className="a4-table a4-tt-table">
                          <thead>
                            <tr>
                              <th colSpan={st.inputLabels.length} className="a4-tt-group-hdr">
                                Inputs
                              </th>
                              <th
                                colSpan={st.outputLabels.length}
                                className="a4-tt-group-hdr a4-tt-group-start"
                              >
                                Outputs
                              </th>
                            </tr>
                            <tr>
                              {st.inputLabels.map((lbl) => (
                                <th key={lbl} className="a4-tt-in">
                                  {lbl}
                                </th>
                              ))}
                              {st.outputLabels.map((lbl, oIdx) => (
                                <th
                                  key={lbl}
                                  className={`a4-tt-out ${
                                    oIdx === 0 ? 'a4-tt-group-start' : ''
                                  }`}
                                >
                                  {lbl}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {st.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.inputs.map((v, iIdx) => (
                                  <td
                                    key={iIdx}
                                    className={`a4-tt-in-cell ${v === 'X' ? 'dc' : ''}`}
                                  >
                                    {v}
                                  </td>
                                ))}
                                {row.outputs.map((v, oIdx) => (
                                  <td
                                    key={oIdx}
                                    className={`a4-tt-out-cell ${v === 1 ? 'hi' : ''} ${
                                      oIdx === 0 ? 'a4-tt-group-start' : ''
                                    }`}
                                  >
                                    {v}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="a4-table-caption a4-tt-sub-title">{st.title}</div>
                    </div>
                  ))}
                </div>
                {report.truthTable.hasSequential && (
                  <div className="a4-table-caption">
                    Note: Circuit includes sequential/clocked IC(s); tables reflect combinational
                    reset/idle state with CLK LOW.
                  </div>
                )}
                </>
              ) : (
                <>
              {report.truthTable.outputLabels.length === 0 ? (
                <div className="a4-empty-note">
                  No wired output LEDs found for truth table generation.
                </div>
              ) : (
                <div className="a4-table-wrap">
                  <table className="a4-table a4-tt-table">
                  <thead>
                    {report.truthTable.inputGroups.length > 1 && (
                      <tr>
                        {report.truthTable.inputGroups.map((grp, gIdx) => (
                          <th
                            key={`grp-${gIdx}`}
                            colSpan={grp.length}
                            className={`a4-tt-group-hdr ${gIdx > 0 ? 'a4-tt-group-start' : ''}`}
                          >
                            Group {gIdx + 1}
                          </th>
                        ))}
                        <th
                          colSpan={report.truthTable.outputLabels.length}
                          className="a4-tt-group-hdr a4-tt-group-start"
                        >
                          Outputs
                        </th>
                      </tr>
                    )}
                    <tr>
                      {report.truthTable.inputLabels.map((lbl, iIdx) => {
                        const isGroupStart =
                          report.truthTable.inputGroups.length > 1 &&
                          iIdx > 0 &&
                          report.truthTable.inputGroups.some((grp) => grp[0] === lbl);
                        return (
                          <th
                            key={lbl}
                            className={`a4-tt-in ${isGroupStart ? 'a4-tt-group-start' : ''}`}
                          >
                            {lbl}
                          </th>
                        );
                      })}
                      {report.truthTable.outputLabels.map((lbl, oIdx) => (
                        <th
                          key={lbl}
                          className={`a4-tt-out ${
                            oIdx === 0 && report.truthTable.inputGroups.length > 1
                              ? 'a4-tt-group-start'
                              : ''
                          }`}
                        >
                          {lbl}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const groups =
                        report.truthTable.inputGroups.length > 0
                          ? report.truthTable.inputGroups
                          : [report.truthTable.inputLabels];
                      const hasMultiGroups = groups.length > 1;
                      const prefixLen = hasMultiGroups
                        ? report.truthTable.inputLabels.length - groups[groups.length - 1].length
                        : 0;

                      // Compute rowSpan & blockIndex for each leading-group combination
                      const rows = report.truthTable.rows;
                      const blockMeta = rows.map(() => ({
                        isBlockStart: false,
                        rowSpan: 0,
                        blockIndex: 0,
                      }));
                      if (hasMultiGroups && prefixLen > 0) {
                        let bIdx = 0;
                        let r = 0;
                        while (r < rows.length) {
                          const key = rows[r].inputs.slice(0, prefixLen).join(',');
                          let span = 1;
                          while (
                            r + span < rows.length &&
                            rows[r + span].inputs.slice(0, prefixLen).join(',') === key
                          ) {
                            span++;
                          }
                          blockMeta[r] = { isBlockStart: true, rowSpan: span, blockIndex: bIdx };
                          for (let k = 1; k < span; k++) {
                            blockMeta[r + k] = {
                              isBlockStart: false,
                              rowSpan: 0,
                              blockIndex: bIdx,
                            };
                          }
                          bIdx++;
                          r += span;
                        }
                      }

                      return rows.map((row, rIdx) => {
                        const meta = blockMeta[rIdx];
                        const trailingOffset = prefixLen;
                        const trailingGrp = groups[groups.length - 1];
                        const trailingCells: { val: 0 | 1 | 'X'; colSpan: number }[] = [];

                        if (hasMultiGroups && prefixLen > 0) {
                          let i = 0;
                          while (i < trailingGrp.length) {
                            const v = row.inputs[trailingOffset + i];
                            let span = 1;
                            if (v === 'X') {
                              while (
                                i + span < trailingGrp.length &&
                                row.inputs[trailingOffset + i + span] === 'X'
                              ) {
                                span++;
                              }
                            }
                            trailingCells.push({ val: v, colSpan: span });
                            i += span;
                          }
                        } else {
                          let i = 0;
                          while (i < row.inputs.length) {
                            const v = row.inputs[i];
                            let span = 1;
                            if (v === 'X') {
                              while (i + span < row.inputs.length && row.inputs[i + span] === 'X') {
                                span++;
                              }
                            }
                            trailingCells.push({ val: v, colSpan: span });
                            i += span;
                          }
                        }

                        return (
                          <tr
                            key={rIdx}
                            className={`${
                              hasMultiGroups && meta.isBlockStart && rIdx > 0
                                ? 'a4-tt-block-start'
                                : ''
                            } ${hasMultiGroups && meta.blockIndex % 2 === 1 ? 'a4-tt-block-alt' : ''}`}
                          >
                            {hasMultiGroups &&
                              meta.isBlockStart &&
                              row.inputs.slice(0, prefixLen).map((v, pIdx) => (
                                <td
                                  key={`p-${pIdx}`}
                                  rowSpan={meta.rowSpan}
                                  className="a4-tt-in-cell a4-tt-prefix-cell"
                                >
                                  {v}
                                </td>
                              ))}
                            {trailingCells.map((cell, cIdx) => (
                              <td
                                key={`t-${cIdx}`}
                                colSpan={cell.colSpan}
                                className={`a4-tt-in-cell ${cell.val === 'X' ? 'dc' : ''} ${
                                  hasMultiGroups && cIdx === 0 ? 'a4-tt-group-start' : ''
                                }`}
                              >
                                {cell.val === 'X' && cell.colSpan > 1
                                  ? `X (×${cell.colSpan})`
                                  : cell.val}
                              </td>
                            ))}
                            {row.outputs.map((v, oIdx) => (
                              <td
                                key={oIdx}
                                className={`a4-tt-out-cell ${v === 1 ? 'hi' : ''} ${
                                  oIdx === 0 && hasMultiGroups ? 'a4-tt-group-start' : ''
                                }`}
                              >
                                {v}
                              </td>
                            ))}
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                  </table>
                </div>
              )}
              {report.truthTable.rows.length < report.truthTable.rawRowCount && (
                <div className="a4-table-caption">
                  Compact truth table: <strong>X</strong> denotes a don&apos;t-care input
                  (collapsed {report.truthTable.rawRowCount} states &rarr;{' '}
                  {report.truthTable.rows.length} rows).
                </div>
              )}
              {report.truthTable.hasSequential && (
                <div className="a4-table-caption">
                  Note: Circuit includes sequential/clocked IC(s); table reflects combinational
                  reset/idle state with CLK LOW.
                </div>
              )}
              {report.truthTable.truncatedInputs && (
                <div className="a4-table-caption">
                  Note: Showing truth table for the first 6 connected inputs (64 combinations).
                </div>
              )}
                </>
              )}
            </section>

              {isCompactReport && renderIcPinoutsSection()}
              </div>

              <footer className="a4-report-footer">
                <span>UIT Digital IC Trainer Kit</span>
                <span>{isCompactReport ? 'Complete Report' : 'Logic & Verification'}</span>
              </footer>
            </div>

            {/* Page 2: Required ICs & DIP Pin Configurations (auto-shown for larger circuits) */}
            {!isCompactReport && report.requiredIcs.length > 0 && (
              <div className="a4-print-sheet a4-page-break">
                <header className="a4-sheet-header a4-sheet-header-compact">
                  <div>
                    <div className="a4-uni">
                      UIT &middot; Digital Electronics Laboratory
                    </div>
                    <h2 className="a4-running-title">Circuit Analysis Report</h2>
                  </div>
                  <div className="a4-running-meta">
                    {report.requiredIcs.reduce((s, r) => s + r.quantity, 0)} IC(s) Required
                  </div>
                </header>

                <div className="a4-sheet-body">
                {renderIcPinoutsSection()}

                {/* 05. IC Utilization Summary */}
                <section className="a4-section">
                  <div className="a4-section-head">
                    <span className="a4-section-num">05</span>
                    <h3 className="a4-section-title">IC Utilization Summary</h3>
                  </div>
                  <div className="a4-table-wrap">
                    <table className="a4-table">
                      <thead>
                        <tr>
                          <th>Part</th>
                          <th>Description</th>
                          <th>Package</th>
                          <th>VCC / GND</th>
                          <th style={{ textAlign: 'center' }}>Gates Used</th>
                          <th style={{ textAlign: 'center' }}>Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.requiredIcs.map((req) => {
                          const vcc = req.ic.pins.find((p) => p.direction === 'VCC')?.pin ?? '—';
                          const gnd = req.ic.pins.find((p) => p.direction === 'GND')?.pin ?? '—';
                          return (
                            <tr key={req.icId}>
                              <td className="a4-mono-bold">{req.ic.name}</td>
                              <td style={{ fontFamily: "'DM Sans', var(--font-sans), sans-serif" }}>
                                {req.purpose}
                              </td>
                              <td>DIP-{req.ic.pinCount}</td>
                              <td>
                                P{vcc} / P{gnd}
                              </td>
                              <td style={{ textAlign: 'center' }}>{req.gatesUsed}</td>
                              <td style={{ textAlign: 'center', fontWeight: 700 }}>
                                {req.quantity}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Minimal Lab Observations & Sign-Off Strip */}
                <section className="a4-section a4-obs-section">
                  <div className="a4-section-head">
                    <span className="a4-section-num">06</span>
                    <h3 className="a4-section-title">Observations &amp; Verification</h3>
                  </div>
                  <div className="a4-obs-box">
                    <div className="a4-obs-line" />
                    <div className="a4-obs-line" />
                    <div className="a4-obs-line" />
                  </div>
                  <div className="a4-signoff-grid">
                    <div className="a4-signoff-field">
                      <span className="a4-signoff-line" />
                      <span>Performed By</span>
                    </div>
                    <div className="a4-signoff-field">
                      <span className="a4-signoff-line" />
                      <span>Date</span>
                    </div>
                    <div className="a4-signoff-field">
                      <span className="a4-signoff-line" />
                      <span>Instructor Signature</span>
                    </div>
                  </div>
                </section>
                </div>

                <footer className="a4-report-footer">
                  <span>UIT Digital IC Trainer Kit</span>
                  <span>Hardware &amp; Pinouts</span>
                </footer>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
