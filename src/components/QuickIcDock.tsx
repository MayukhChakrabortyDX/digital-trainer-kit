import React, { useEffect, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Tooltip } from '@fluentui/react-components';
import { IC_CATALOG } from '../data/ics';
import type { CustomIcBlueprint, IcDefinition } from '../types/trainer';
import { IcSchematicsModal } from './IcSchematicsModal';

interface QuickIcDockProps {
  activeBank: string; // '74xx' | 'CUSTOM' | 'C01-XX' ...
  banks: string[];
  onTurnKnob: () => void;
  onLoadCustomFile: () => void;
  onSaveSeries: (seriesName: string) => void;
  placingIcId: string | null;
  onSelectForPlace: (icId: string) => void;
  customIcs: CustomIcBlueprint[];
  onSaveCustomIc: (bp: CustomIcBlueprint) => void;
  onDeleteCustomIc: (id: string) => void;
}

const DraggableIcChip: React.FC<{
  ic: IcDefinition;
  isCustom?: boolean;
  isSelected: boolean;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onDelete?: () => void;
}> = ({ ic, isCustom, isSelected, onClick, onContextMenu, onDelete }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `dock-${ic.id}`,
    data: { icId: ic.id },
  });

  return (
    <Tooltip
      content={`${ic.name}: ${ic.title} (DIP-${ic.pinCount}) — Drag onto breadboard or click to place • Right-click for menu`}
      relationship="description"
      positioning="above"
    >
      <div className={`dock-chip-wrap ${isCustom ? 'custom' : ''}`}>
        <button
          ref={setNodeRef}
          type="button"
          className={`dock-ic-chip ${isCustom ? 'custom' : ''} ${isSelected ? 'selected' : ''} ${isDragging ? 'dragging' : ''}`}
          onClick={onClick}
          onContextMenu={onContextMenu}
          {...listeners}
          {...attributes}
        >
          <span className="dock-ic-notch" />
          <span className="dock-ic-name">{ic.name}</span>
          <span className="dock-ic-sub">
            {isCustom ? 'Custom' : ic.title.split(' ')[0]}
          </span>
        </button>
        {isCustom && onDelete && (
          <button
            type="button"
            className="dock-ic-del"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title={`Remove ${ic.name} from tray`}
            aria-label={`Remove ${ic.name}`}
          >
            ×
          </button>
        )}
      </div>
    </Tooltip>
  );
};

export const QuickIcDock: React.FC<QuickIcDockProps> = ({
  activeBank,
  banks,
  onTurnKnob,
  onLoadCustomFile,
  onSaveSeries,
  placingIcId,
  onSelectForPlace,
  customIcs,
  onSaveCustomIc,
  onDeleteCustomIc,
}) => {
  const bankIdx = Math.max(0, banks.indexOf(activeBank));
  const knobAngle = -45 + bankIdx * (banks.length > 1 ? 90 / (banks.length - 1) : 0);
  const isCustomBank = activeBank !== '74xx';

  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    ic: IcDefinition;
    blueprint?: CustomIcBlueprint;
  } | null>(null);

  const [schematicTarget, setSchematicTarget] = useState<{
    ic: IcDefinition;
    blueprint?: CustomIcBlueprint;
  } | null>(null);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  const handleSaveBuiltInIc = (ic: IcDefinition) => {
    const payload = {
      id: ic.id,
      name: ic.name,
      title: ic.title,
      category: ic.category,
      pinCount: ic.pinCount,
      description: ic.description,
      pins: ic.pins,
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ic.name.toLowerCase()}.ic.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveTargetIc = (ic: IcDefinition, blueprint?: CustomIcBlueprint) => {
    if (blueprint) {
      onSaveCustomIc(blueprint);
    } else {
      handleSaveBuiltInIc(ic);
    }
  };

  const toCustomIcDef = (bp: CustomIcBlueprint): IcDefinition => ({
    id: bp.id,
    name: bp.name,
    title: bp.description,
    category: 'Combinational',
    pinCount: bp.pinCount,
    description: bp.description,
    pins: [],
    evaluate: () => ({ outputs: {} }),
  });

  const visibleCustomIcs = isCustomBank
    ? customIcs.filter((bp) =>
        activeBank === 'CUSTOM'
          ? !bp.series || bp.series === 'CUSTOM'
          : (bp.series || 'C-AA-XXXX') === activeBank
      )
    : [];

  return (
    <div className="quick-ic-dock">
      {/* Rotary Bank Selector Knob + Load Cap */}
      <div className="dock-knob-bay">
        <Tooltip
          content="Click rim to turn knob (74xx / Custom Series) • Right-click or click center cap to LOAD IC/Series (.json)"
          relationship="description"
          positioning="above"
        >
          <div
            className="rotary-knob-outer"
            onClick={onTurnKnob}
            onContextMenu={(e) => {
              e.preventDefault();
              onLoadCustomFile();
            }}
            role="button"
            tabIndex={0}
            aria-label={`IC Bank Knob: ${activeBank}`}
          >
            <div
              className="rotary-knob-dial"
              style={{ transform: `rotate(${knobAngle}deg)` }}
            >
              <span className="rotary-knob-tick" />
            </div>
            <button
              type="button"
              className="rotary-knob-cap"
              onClick={(e) => {
                e.stopPropagation();
                onLoadCustomFile();
              }}
              title="Load Custom IC or Series (.json)"
            >
              LOAD
            </button>
          </div>
        </Tooltip>

        <div className="dock-bank-meta">
          <span className="dock-bank-name">{activeBank}</span>
          {isCustomBank ? (
            <button
              type="button"
              className="dock-save-ser-btn"
              onClick={() => onSaveSeries(activeBank)}
              disabled={visibleCustomIcs.length === 0}
              title={`Save entire ${activeBank} series (.json)`}
            >
              SAVE SER
            </button>
          ) : (
            <span className="dock-sub-hint">TURN / LOAD</span>
          )}
        </div>
      </div>

      {/* IC Chips in ESD Foam */}
      <div className="dock-chips-row">
        {!isCustomBank ? (
          IC_CATALOG.map((ic) => (
            <DraggableIcChip
              key={ic.id}
              ic={ic}
              isSelected={placingIcId === ic.id}
              onClick={() => onSelectForPlace(ic.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setCtxMenu({ x: e.clientX, y: e.clientY, ic });
              }}
            />
          ))
        ) : visibleCustomIcs.length === 0 ? (
          <div className="dock-empty-custom">
            No custom ICs in <strong>{activeBank}</strong> yet — click{' '}
            <strong>MAKE IC</strong> above or click <strong>LOAD</strong> on the
            knob.
          </div>
        ) : (
          visibleCustomIcs.map((bp) => {
            const def = toCustomIcDef(bp);
            return (
              <DraggableIcChip
                key={bp.id}
                ic={def}
                isCustom
                isSelected={placingIcId === bp.id}
                onClick={() => onSelectForPlace(bp.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCtxMenu({ x: e.clientX, y: e.clientY, ic: def, blueprint: bp });
                }}
                onDelete={() => onDeleteCustomIc(bp.id)}
              />
            );
          })
        )}
      </div>

      {ctxMenu && (
        <div
          className="ic-context-menu"
          style={{
            left: Math.min(ctxMenu.x, window.innerWidth - 175),
            top: Math.max(10, ctxMenu.y - 74),
          }}
          onMouseDown={(e) => e.stopPropagation()}
          role="menu"
        >
          <div className="ic-context-header">{ctxMenu.ic.name}</div>
          <button
            type="button"
            className="ic-context-item"
            role="menuitem"
            onClick={() => {
              setSchematicTarget({
                ic: ctxMenu.ic,
                blueprint: ctxMenu.blueprint,
              });
              setCtxMenu(null);
            }}
          >
            VIEW SCHEMATICS
          </button>
          <button
            type="button"
            className="ic-context-item"
            role="menuitem"
            onClick={() => {
              handleSaveTargetIc(ctxMenu.ic, ctxMenu.blueprint);
              setCtxMenu(null);
            }}
          >
            SAVE IC (.JSON)
          </button>
        </div>
      )}

      <IcSchematicsModal
        ic={schematicTarget?.ic ?? null}
        blueprint={schematicTarget?.blueprint}
        onClose={() => setSchematicTarget(null)}
        onSaveIc={() => {
          if (schematicTarget) {
            handleSaveTargetIc(schematicTarget.ic, schematicTarget.blueprint);
          }
        }}
      />
    </div>
  );
};
