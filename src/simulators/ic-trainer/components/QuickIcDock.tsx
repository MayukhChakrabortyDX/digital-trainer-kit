import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Tooltip } from '@fluentui/react-components';
import { IC_CATALOG } from '../data/ics';
import type { CustomIcBlueprint, IcDefinition } from '../types/trainer';
import { IcSchematicsModal } from './IcSchematicsModal';

interface QuickIcDockProps {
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
}> = React.memo(({ ic, isCustom, isSelected, onClick, onContextMenu, onDelete }) => {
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
          <span className="dock-ic-name">
            {(() => {
              const m = ic.name.match(/^(.*?)(\d+)$/);
              if (!m) return ic.name;
              return (
                <>
                  {m[1]}
                  <span className="dock-ic-code">{m[2]}</span>
                </>
              );
            })()}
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
});

export const QuickIcDock: React.FC<QuickIcDockProps> = React.memo(({
  placingIcId,
  onSelectForPlace,
  customIcs,
  onSaveCustomIc,
  onDeleteCustomIc,
}) => {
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

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const animRafRef = useRef<number | null>(null);
  const targetScrollRef = useRef<number>(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollArrows = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = scrollRef.current;
      if (!el) return;
      const nextLeft = el.scrollLeft > 2;
      const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
      setCanScrollRight((prev) => (prev === nextRight ? prev : nextRight));
    });
  }, []);

  const animateScrollTo = useCallback((nextTarget: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    targetScrollRef.current = Math.max(0, Math.min(maxScroll, nextTarget));

    if (animRafRef.current !== null) return;
    const step = () => {
      const container = scrollRef.current;
      if (!container) {
        animRafRef.current = null;
        return;
      }
      const diff = targetScrollRef.current - container.scrollLeft;
      if (Math.abs(diff) <= 0.5) {
        container.scrollLeft = targetScrollRef.current;
        animRafRef.current = null;
        return;
      }
      container.scrollLeft += diff * 0.24;
      animRafRef.current = window.requestAnimationFrame(step);
    };
    animRafRef.current = window.requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    updateScrollArrows();
    const el = scrollRef.current;
    const ro =
      typeof ResizeObserver !== 'undefined' && el
        ? new ResizeObserver(updateScrollArrows)
        : null;
    if (ro && el) ro.observe(el);
    window.addEventListener('resize', updateScrollArrows);
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      if (animRafRef.current !== null) {
        window.cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
      ro?.disconnect();
      window.removeEventListener('resize', updateScrollArrows);
    };
  }, [updateScrollArrows, customIcs.length]);

  const scrollByDelta = (delta: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const base = animRafRef.current !== null ? targetScrollRef.current : el.scrollLeft;
    animateScrollTo(base + delta);
  };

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

  return (
    <div className="quick-ic-dock">
      {/* Metallic Recessed 2-Row Horizontal IC Bay with Smooth Edge Arrows */}
      <div className="dock-chips-viewport">
        <button
          type="button"
          className={`dock-scroll-arrow left ${canScrollLeft ? 'visible' : 'hidden'}`}
          onClick={() => scrollByDelta(-180)}
          aria-label="Scroll ICs left"
          aria-hidden={!canScrollLeft}
          tabIndex={canScrollLeft ? 0 : -1}
          title="More ICs left"
        >
          ◀
        </button>

        <div
          ref={scrollRef}
          className="dock-chips-row"
          onScroll={() => {
            if (animRafRef.current === null && scrollRef.current) {
              targetScrollRef.current = scrollRef.current.scrollLeft;
            }
            updateScrollArrows();
          }}
          onWheel={(e) => {
            const el = scrollRef.current;
            if (!el) return;
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              const base =
                animRafRef.current !== null ? targetScrollRef.current : el.scrollLeft;
              animateScrollTo(base + e.deltaY);
            }
          }}
        >
          {IC_CATALOG.map((ic) => (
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
          ))}
          {customIcs.map((bp) => {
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
          })}
        </div>

        <button
          type="button"
          className={`dock-scroll-arrow right ${canScrollRight ? 'visible' : 'hidden'}`}
          onClick={() => scrollByDelta(180)}
          aria-label="Scroll ICs right"
          aria-hidden={!canScrollRight}
          tabIndex={canScrollRight ? 0 : -1}
          title="More ICs right"
        >
          ▶
        </button>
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
});
