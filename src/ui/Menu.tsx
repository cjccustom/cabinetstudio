// A button that opens a short menu: the File menu now, the design toolbar's menus next. Keyboard: Enter,
// Space or ↓ opens it; ↑↓ move; Enter runs; Escape closes it and only it (the selection stays picked).
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface MenuItem {
  id: string;
  label: string;
  keyLabel?: string;
  /** A check mark for an on/off item (menuitemcheckbox); a radio-style choice uses `checked` too. */
  checked?: boolean;
  disabled?: boolean;
  title?: string;
  /** Draw a divider above this item. */
  sep?: boolean;
  run: () => void;
}

export function MenuButton({ label, title, items, className = '', align = 'left', children }: { label: string; title?: string; items: MenuItem[]; className?: string; align?: 'left' | 'right'; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const focusItem = (i: number) => {
    const list = [...(wrap.current?.querySelectorAll<HTMLButtonElement>('[role^=menuitem]:not([disabled])') ?? [])];
    if (list.length) list[(i + list.length) % list.length].focus();
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    // Capture: Escape closes the menu before anything else hears it (it mustn't also deselect)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setOpen(false); btn.current?.focus(); } };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key, true);
    setTimeout(() => focusItem(0), 0);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', key, true); };
  }, [open]);
  const onListKey = (e: React.KeyboardEvent) => {
    const list = [...(wrap.current?.querySelectorAll<HTMLButtonElement>('[role^=menuitem]:not([disabled])') ?? [])];
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(at + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(at - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusItem(0); }
    else if (e.key === 'End') { e.preventDefault(); focusItem(-1); }
    else if (e.key === 'Tab') setOpen(false);
  };
  return (
    <div className={`menu-wrap ${className}`} ref={wrap}>
      <button ref={btn} className={`menu-btn${open ? ' open' : ''}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} title={title}
        onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}>
        {children}{label && <span>{label}</span>}<span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className={`menu-pop ${align}`} role="menu" id={id} aria-label={label || title} onKeyDown={onListKey}>
          {items.map((it) => (
            <div key={it.id} className={it.sep ? 'menu-sep' : undefined}>
              <button role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.checked} disabled={it.disabled} title={it.title}
                onClick={() => { setOpen(false); it.run(); }}>
                <span className="menu-check" aria-hidden="true">{it.checked ? '✓' : ''}</span>
                <span className="menu-label">{it.label}</span>
                {it.keyLabel && <kbd>{it.keyLabel}</kbd>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
