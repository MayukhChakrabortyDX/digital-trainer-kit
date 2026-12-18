import { CUSTOM_IC_MAP } from '../data/ics';
import type {
  CustomIcBlueprint,
  IcDefinition,
  IcPinDef,
  JumperWire,
  SignalLevel,
} from '../types/trainer';
import { normalizeNodeId, runSimulation } from './simulator';

const STORAGE_KEY = 'dt241-custom-ics';

export interface DetectedCircuitPorts {
  inputs: { nodeId: string; defaultLabel: string }[];
  outputs: { nodeId: string; defaultLabel: string }[];
}

/**
 * Inspects all wires on the trainer kit to find which Input Switches (S0..S13),
 * Clock (CLK), and Output LEDs (L0..L13) are wired to the breadboards.
 */
export function detectCircuitPorts(wires: JumperWire[]): DetectedCircuitPorts {
  const connected = new Set<string>();
  for (const w of wires) {
    connected.add(normalizeNodeId(w.from));
    connected.add(normalizeNodeId(w.to));
  }

  const inputs: { nodeId: string; defaultLabel: string }[] = [];
  for (let i = 0; i < 14; i++) {
    const id = `kit:in:${i}`;
    if (connected.has(id)) {
      inputs.push({ nodeId: id, defaultLabel: `IN${i}` });
    }
  }
  if (connected.has('kit:clk:0')) {
    inputs.push({ nodeId: 'kit:clk:0', defaultLabel: 'CLK' });
  }

  const outputs: { nodeId: string; defaultLabel: string }[] = [];
  for (let i = 0; i < 14; i++) {
    const id = `kit:out:${i}`;
    if (connected.has(id)) {
      outputs.push({ nodeId: id, defaultLabel: `OUT${i}` });
    }
  }

  return { inputs, outputs };
}

function ttlToBool(level: SignalLevel): boolean {
  return level !== 'LOW';
}

function encodeSubStates(
  unitIndex: number,
  subStates: Record<string, Record<string, number>>,
  acc: Record<string, number>
): void {
  for (const [icId, st] of Object.entries(subStates)) {
    for (const [k, v] of Object.entries(st)) {
      acc[`u${unitIndex}::${icId}::${k}`] = v;
    }
  }
}

function decodeSubStates(
  unitIndex: number,
  flat: Record<string, number>
): Record<string, Record<string, number>> {
  const prefix = `u${unitIndex}::`;
  const nested: Record<string, Record<string, number>> = {};
  for (const [compound, v] of Object.entries(flat)) {
    if (!compound.startsWith(prefix)) continue;
    const rest = compound.slice(prefix.length);
    const sep = rest.indexOf('::');
    if (sep === -1) continue;
    const icId = rest.slice(0, sep);
    const key = rest.slice(sep + 2);
    if (!nested[icId]) nested[icId] = {};
    nested[icId][key] = v;
  }
  return nested;
}

export function compileCustomIc(bp: CustomIcBlueprint): IcDefinition {
  const pins: IcPinDef[] = Array.from({ length: bp.pinCount }, (_, idx) => {
    const pin = idx + 1;
    if (pin === bp.vccPin) {
      return { pin, name: 'VCC', direction: 'VCC', description: '+5V Supply' };
    }
    if (pin === bp.gndPin) {
      return { pin, name: 'GND', direction: 'GND', description: 'Ground (0V)' };
    }
    const binding = bp.pinBindings[pin];
    if (binding) {
      return {
        pin,
        name: binding.label.slice(0, 6) || `P${pin}`,
        direction: binding.direction,
        description: `${binding.direction === 'INPUT' ? 'Input' : 'Output'} (${binding.sourceNodeId})`,
      };
    }
    return { pin, name: 'NC', direction: 'NC', description: 'Not Connected' };
  });

  const cleanName = bp.name.trim().toUpperCase().slice(0, 8) || 'CUSTOM';

  return {
    id: bp.id,
    name: cleanName,
    title: bp.description.trim() || 'Custom Breadboard IC',
    category: 'Combinational',
    pinCount: bp.pinCount,
    description: bp.description.trim() || 'User-created custom IC from breadboard circuit.',
    pins,
    evaluate: ({ readPin, prevState, allowEdge = true }) => {
      const unitCount = Math.max(
        1,
        bp.integration ?? 1,
        ...Object.values(bp.pinBindings).map((b) => (b.unitIndex ?? 0) + 1)
      );

      const outputs: Record<number, 0 | 1 | null> = {};
      const nextFlat: Record<string, number> = {};

      for (let u = 0; u < unitCount; u++) {
        const subInputs = Array<boolean>(14).fill(false);
        let subClockHigh = false;
        let hasUnitBindings = false;

        for (const [pinStr, binding] of Object.entries(bp.pinBindings)) {
          if ((binding.unitIndex ?? 0) !== u) continue;
          hasUnitBindings = true;
          if (binding.direction !== 'INPUT') continue;
          const val = ttlToBool(readPin(Number(pinStr)));
          if (binding.sourceNodeId === 'kit:clk:0') {
            subClockHigh = val;
          } else if (binding.sourceNodeId.startsWith('kit:in:')) {
            const idx = Number(binding.sourceNodeId.split(':')[2]);
            if (idx >= 0 && idx < 14) {
              subInputs[idx] = val;
            }
          }
        }

        if (!hasUnitBindings) continue;

        const simRes = runSimulation({
          powerOn: true,
          inputSwitches: subInputs,
          clockHigh: subClockHigh,
          placedIcs: bp.ics,
          wires: bp.wires,
          prevInternalStates: decodeSubStates(u, prevState),
          allowSequentialEdge: allowEdge,
        });

        if (allowEdge) {
          encodeSubStates(u, simRes.icInternalStates, nextFlat);
        }

        for (const [pinStr, binding] of Object.entries(bp.pinBindings)) {
          if ((binding.unitIndex ?? 0) !== u || binding.direction !== 'OUTPUT') {
            continue;
          }
          const pin = Number(pinStr);
          if (binding.sourceNodeId.startsWith('kit:out:')) {
            const idx = Number(binding.sourceNodeId.split(':')[2]);
            const lvl = simRes.ledStates[idx] ?? 'FLOAT';
            outputs[pin] = lvl === 'HIGH' ? 1 : lvl === 'LOW' ? 0 : null;
          }
        }
      }

      return {
        outputs,
        nextState: allowEdge ? nextFlat : prevState,
      };
    },
  };
}

const CUSTOM_BLUEPRINT_MAP: Record<string, CustomIcBlueprint> = {};

export function registerCustomIcs(blueprints: CustomIcBlueprint[]): void {
  for (const key of Object.keys(CUSTOM_IC_MAP)) {
    delete CUSTOM_IC_MAP[key];
  }
  for (const key of Object.keys(CUSTOM_BLUEPRINT_MAP)) {
    delete CUSTOM_BLUEPRINT_MAP[key];
  }
  for (const bp of blueprints) {
    CUSTOM_IC_MAP[bp.id] = compileCustomIc(bp);
    CUSTOM_BLUEPRINT_MAP[bp.id] = bp;
  }
}

export function getRegisteredCustomBlueprint(id: string): CustomIcBlueprint | undefined {
  return CUSTOM_BLUEPRINT_MAP[id];
}

export function loadCustomIcBlueprints(): CustomIcBlueprint[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomIcBlueprints(blueprints: CustomIcBlueprint[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(blueprints));
  } catch {
    // Ignore storage errors
  }
}
