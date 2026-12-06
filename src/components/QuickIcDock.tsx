import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Text, Tooltip } from '@fluentui/react-components';
import { IC_CATALOG } from '../data/ics';
import type { IcDefinition } from '../types/trainer';

interface QuickIcDockProps {
  placingIcId: string | null;
  onSelectForPlace: (icId: string) => void;
}

const DraggableIcChip: React.FC<{
  ic: IcDefinition;
  isSelected: boolean;
  onClick: () => void;
}> = ({ ic, isSelected, onClick }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `dock-${ic.id}`,
    data: { icId: ic.id },
  });

  return (
    <Tooltip
      content={`${ic.name}: ${ic.title} (DIP-${ic.pinCount}) — Drag onto breadboard or click to place`}
      relationship="description"
      positioning="above"
    >
      <button
        ref={setNodeRef}
        type="button"
        className={`dock-ic-chip ${isSelected ? 'selected' : ''} ${isDragging ? 'dragging' : ''}`}
        onClick={onClick}
        {...listeners}
        {...attributes}
      >
        <span className="dock-ic-notch" />
        <span className="dock-ic-name">{ic.id}</span>
        <span className="dock-ic-sub">{ic.title.split(' ')[0]}</span>
      </button>
    </Tooltip>
  );
};

export const QuickIcDock: React.FC<QuickIcDockProps> = ({
  placingIcId,
  onSelectForPlace,
}) => {
  return (
    <div className="quick-ic-dock">
      <div className="dock-label-col">
        <Text size={200} weight="semibold">
          74xx IC TRAY
        </Text>
        <span className="dock-sub-hint">DRAG TO BB</span>
      </div>
      <div className="dock-chips-row">
        {IC_CATALOG.map((ic) => (
          <DraggableIcChip
            key={ic.id}
            ic={ic}
            isSelected={placingIcId === ic.id}
            onClick={() => onSelectForPlace(ic.id)}
          />
        ))}
      </div>
    </div>
  );
};
