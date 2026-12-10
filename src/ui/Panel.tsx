// The dividers between the design view and its panels (CS-654 W3): drag to resize, double-click (or Enter)
// to go back to the automatic width, arrow keys to nudge. Widths are kept on this device only.
import { useRef } from 'react';
import { LIMITS, usePrefs } from './workspacePrefs';

export function Divider({ side, width }: { side: 'left' | 'right'; width: number }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const [lo, hi] = LIMITS[side];
  const set = (w: number | null) => usePrefs.getState().setPrefs(side === 'left' ? { leftWidth: w } : { rightWidth: w });
  const sign = side === 'left' ? 1 : -1;
  return (
    <div className={`divider ${side}`} role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label={side === 'left' ? 'Resize the left panel' : 'Resize the right panel'} aria-valuemin={lo} aria-valuemax={hi} aria-valuenow={width}
      title="Drag to resize · double-click for the automatic width"
      onPointerDown={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); start.current = { x: e.clientX, w: width }; }}
      onPointerMove={(e) => { const s = start.current; if (s) set(s.w + sign * (e.clientX - s.x)); }}
      onPointerUp={() => { start.current = null; }}
      onPointerCancel={() => { start.current = null; }}
      onDoubleClick={() => set(null)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 32 : 8;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); set(width + (e.key === 'ArrowRight' ? 1 : -1) * sign * step); }
        else if (e.key === 'Home') { e.preventDefault(); set(lo); }
        else if (e.key === 'End') { e.preventDefault(); set(hi); }
        else if (e.key === 'Enter') { e.preventDefault(); set(null); }
      }} />
  );
}
