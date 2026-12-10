import { useEffect, useRef, useState } from 'react';

export interface HwSelectOption<T extends string | number> {
  value: T;
  label: string;
}

interface HwSelectProps<T extends string | number> {
  value: T;
  options: HwSelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  compact?: boolean;
  ariaLabel?: string;
}

export function HwSelect<T extends string | number>({
  value,
  options,
  onChange,
  disabled = false,
  compact = false,
  ariaLabel,
}: HwSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [scrollHint, setScrollHint] = useState({ top: false, bot: false });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const syncScrollHint = () => {
    const el = menuRef.current;
    if (!el) return;
    setScrollHint({
      top: el.scrollTop > 2,
      bot: el.scrollTop + el.clientHeight < el.scrollHeight - 2,
    });
  };

  useEffect(() => {
    if (!open) return;
    syncScrollHint();
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeOption = options.find((o) => o.value === value) ?? options[0];

  return (
    <div
      ref={wrapRef}
      className={`hw-select-wrap ${compact ? 'compact' : ''} ${disabled ? 'disabled' : ''}`}
    >
      <button
        type="button"
        className={`hw-select-trigger ${open ? 'open' : ''}`}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="hw-select-val">{activeOption?.label ?? ''}</span>
        <span className="hw-select-caret">▾</span>
      </button>

      {open && !disabled && (
        <div
          ref={menuRef}
          className="hw-select-menu"
          role="listbox"
          onScroll={syncScrollHint}
        >
          {scrollHint.top && (
            <div className="hw-scroll-shadow top" aria-hidden="true" />
          )}
          {options.map((opt) => (
            <button
              key={String(opt.value)}
              type="button"
              role="option"
              aria-selected={opt.value === value}
              className={`hw-select-item ${opt.value === value ? 'active' : ''}`}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
            >
              {opt.label}
            </button>
          ))}
          {scrollHint.bot && (
            <div className="hw-scroll-shadow bot" aria-hidden="true" />
          )}
        </div>
      )}
    </div>
  );
}
