// The right-click menu (CS-654 W5): what can be done to what is picked, from the one action registry, so each
// action has the same name and key here as in ⌘K and the keyboard. Opened by right-clicking a cabinet in the
// design view or a row of the outline, or with the menu key / Shift+F10 on an outline row.
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { contextActions, keyText, type Action } from './actions';

interface MenuState { at: { x: number; y: number } | null; open: (x: number, y: number) => void; close: () => void }
export const useContextMenu = create<MenuState>((set) => ({
  at: null,
  open: (x, y) => set({ at: { x, y } }),
  close: () => set({ at: null }),
}));

export function ContextMenu({ run }: { run: (a: Action) => void }) {
  const at = useContextMenu((s) => s.at);
  const close = useContextMenu((s) => s.close);
  const ref = useRef<HTMLDivElement>(null);
  const items = at ? contextActions() : [];
  // Where focus was, to give it back on Esc
  const back = useRef<Element | null>(null);
  useEffect(() => {
    if (!at) return;
    back.current = document.activeElement;
    const first = ref.current?.querySelector<HTMLButtonElement>('[role=menuitem]');
    first?.focus();
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const blur = () => close();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', blur);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('blur', blur); window.removeEventListener('resize', blur); };
  }, [at, close]);
  if (!at) return null;
  // Kept inside the window
  const w = 240, h = 32 * Math.max(1, items.length) + 12;
  const x = Math.min(at.x, window.innerWidth - w - 8), y = Math.min(at.y, window.innerHeight - h - 8);
  const keys = (e: React.KeyboardEvent) => {
    const list = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]') ?? [])];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus(); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); list[e.key === 'Home' ? 0 : list.length - 1]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); close(); (back.current as HTMLElement | null)?.focus?.(); }
  };
  return (
    <div ref={ref} className="ctx-menu" role="menu" aria-label="Actions for what is picked" style={{ left: x, top: y }} onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}>
      {!items.length && <div className="ctx-empty muted">Nothing to do here</div>}
      {items.map((a, i) => (
        <button key={a.id} role="menuitem" className={`ctx-item${i > 0 && items[i - 1].group !== a.group ? ' sep' : ''}${a.id === 'sel:delete' ? ' danger' : ''}`}
          onClick={() => { close(); (back.current as HTMLElement | null)?.focus?.(); run(a); }}>
          <span>{a.label}</span>
          {a.keyLabel && <kbd>{keyText(a.keyLabel)}</kbd>}
        </button>
      ))}
    </div>
  );
}
