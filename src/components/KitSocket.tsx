import React from 'react';
import { Tooltip } from '@fluentui/react-components';
import type { SignalLevel } from '../types/trainer';

interface KitSocketProps {
  nodeId: string;
  label?: string;
  ringColor?: string;
  signal?: SignalLevel;
  isWireStart?: boolean;
}

export const KitSocket: React.FC<KitSocketProps> = ({
  nodeId,
  label,
  ringColor = '#64748b',
  signal = 'FLOAT',
  isWireStart = false,
}) => {
  const isConflict = signal === 'CONFLICT';

  return (
    <div className="kit-socket-wrap">
      <Tooltip
        content={`${label ?? nodeId} (${signal}) — Click or drag to wire`}
        relationship="label"
        positioning="above"
      >
        <button
          type="button"
          data-node-id={nodeId}
          className="kit-socket-btn"
          style={{
            borderColor: isWireStart
              ? '#facc15'
              : isConflict
                ? '#f97316'
                : ringColor,
            boxShadow: isWireStart
              ? '0 0 0 3px rgba(250, 204, 21, 0.45)'
              : '0 1px 3px rgba(0, 0, 0, 0.35), inset 0 2px 4px rgba(0, 0, 0, 0.85)',
          }}
        >
          <span className="kit-socket-pin" />
        </button>
      </Tooltip>
      {label && <span className="kit-socket-label">{label}</span>}
    </div>
  );
};
