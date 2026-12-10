import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface FloatingHardwareWindowProps {
  title: string;
  tag?: string;
  isOpen: boolean;
  initialPos?: { x: number; y: number };
  width?: number;
  onClose: () => void;
  onMove?: () => void;
  children: React.ReactNode;
}

export const FloatingHardwareWindow: React.FC<FloatingHardwareWindowProps> = ({
  title,
  tag = 'BENCH INSTRUMENT',
  isOpen,
  initialPos = { x: 960, y: 110 },
  width = 252,
  onClose,
  onMove,
  children,
}) => {
  const [pos, setPos] = useState(initialPos);
  const [minimized, setMinimized] = useState(false);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      const nextX = Math.max(
        8,
        Math.min(window.innerWidth - width - 8, dragRef.current.origX + dx)
      );
      const nextY = Math.max(
        8,
        Math.min(window.innerHeight - 48, dragRef.current.origY + dy)
      );
      setPos({ x: nextX, y: nextY });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [width]);

  useLayoutEffect(() => {
    onMove?.();
  }, [pos, minimized, isOpen, onMove]);

  if (!isOpen) return null;

  return (
    <div
      className="hw-float-win"
      style={{ left: pos.x, top: pos.y, width }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <span className="chassis-screw tl" />
      <span className="chassis-screw tr" />
      <span className="chassis-screw bl" />
      <span className="chassis-screw br" />

      <div
        className="hw-float-titlebar"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pos.x,
            origY: pos.y,
          };
        }}
        title="Drag to move instrument window"
      >
        <div className="hw-float-title-group">
          <span className="hw-float-tag">{tag}</span>
          <span className="hw-float-title">{title}</span>
        </div>

        <div
          className="hw-float-btns"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="hw-float-btn"
            onClick={() => setMinimized((m) => !m)}
            title={minimized ? 'Expand instrument' : 'Minimize instrument'}
            aria-label={minimized ? 'Expand' : 'Minimize'}
          >
            {minimized ? '□' : '—'}
          </button>
          <button
            type="button"
            className="hw-float-btn close"
            onClick={onClose}
            title="Close instrument"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
      </div>

      {!minimized && <div className="hw-float-body">{children}</div>}
    </div>
  );
};
