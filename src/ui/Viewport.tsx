// Where a 3D view goes: the 3D canvas when this browser can draw it, else a 2D drawing in its place with
// a note saying why. A 3D view that fails (no graphics context, a lost GPU) is caught here and turns into
// the 2D drawing, so the rest of the app carries on. The 2D stand-ins reuse the drawings' own views.
import { Component, useMemo, type ReactNode } from 'react';
import { graphicsFailed, setGraphicsPreference, useGraphics, type GraphicsState } from '../graphics';
import { useStore, type ViewMode } from '../store';
import { floorPlan, wallElevation } from '../drawings/views';
import { drawingCss } from '../drawings/draw';
import { pieceDrawingSvg } from '../drawings/pieceViews';
import { useContextMenu } from './ContextMenu';
import { fmt } from '../units';
import type { TablePart } from '../model/tableParts';
import type { WallId } from '../model/types';

class GLBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { graphicsFailed(e?.message || 'the graphics context couldn’t be created'); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** What's on instead of 3D, and why; the browser's own report folded away for diagnosing. */
export function GraphicsNote({ g, what }: { g: GraphicsState; what: string }) {
  const entries = Object.entries(g.details);
  return (
    <div className="graphics-note" role="status">
      <strong>{what} in 2D.</strong> {g.reason}
      {entries.length > 0 && <details><summary>Details</summary><dl>{entries.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></details>}
      {g.forced ? <button className="mini" onClick={() => setGraphicsPreference('3d')}>Try 3D</button> : null}
    </div>
  );
}

/** A 3D view, or its 2D stand-in. */
export function Viewport3D({ children, fallback, what = 'Showing this view' }: { children: ReactNode; fallback: ReactNode; what?: string }) {
  const g = useGraphics();
  const flat = <div className="viewport-2d"><GraphicsNote g={g} what={what} />{fallback}</div>;
  if (g.mode === '2d') return flat;
  return <GLBoundary fallback={flat}>{children}</GLBoundary>;
}

const svgOf = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 6" class="dwg" font-family="Helvetica, Arial, sans-serif"><style>${drawingCss.replace(/\.dwg /g, '')}</style>${inner}</svg>`;

/**
 * The design without 3D: the plan (for the 3D and plan views) or the wall's elevation, drawn as on the
 * drawings, with the cabinets in view listed to pick (Shift adds to a group), so every panel that
 * edits the selection works the same.
 */
export function Design2D({ view }: { view: ViewMode }) {
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedId);
  const group = useStore((s) => s.group);
  const select = useStore((s) => s.select);
  const wall = view.startsWith('elev-') ? (view.slice(5) as WallId) : null;
  const svg = useMemo(() => {
    try {
      const f = { x: 0.2, y: 0.2, w: 9.6, h: 5.6 };
      return svgOf(wall ? wallElevation(project, wall, f, 'shop').svg : floorPlan(project, f).svg);
    } catch (e) { return `<p class="warn">This view couldn’t be drawn: ${(e as Error).message}</p>`; }
  }, [project, wall]);
  const inView = project.cabinets.filter((c) => !wall || c.wall === wall);
  const on = new Set(group.length ? group : selectedId ? [selectedId] : []);
  return (
    <div className="design-2d">
      <div className="design-2d-pick" aria-label="Cabinets in this view">
        {inView.length === 0 && <span className="hint">No cabinets {wall ? 'on this wall' : 'in this room'} yet: add them from the Library on the left, or Add (A).</span>}
        {inView.map((c) => (
          <button key={c.id} className={`chip${on.has(c.id) ? ' on' : ''}`} aria-pressed={on.has(c.id)} title="Click to select; Shift-click to add to a group"
            onClick={(e) => select(c.id, e.shiftKey || e.metaKey || e.ctrlKey)}
            onContextMenu={(e) => { e.preventDefault(); if (!on.has(c.id)) select(c.id); useContextMenu.getState().open(e.clientX, e.clientY); }}>
            {c.name || c.id} <span className="muted">{fmt(c.width)} · {c.wall}</span>
          </button>
        ))}
        {on.size > 0 && <button className="mini" onClick={() => select(null)}>Clear selection</button>}
      </div>
      <div className="design-2d-dwg" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}

/** A piece of furniture (or a part) without 3D: front and side, drawn from the same parts as the 3D. */
export function Parts2D({ name, parts }: { name: string; parts: TablePart[] }) {
  const svg = useMemo(() => {
    try { return pieceDrawingSvg({ id: 'view', name, kind: 'table', parts, scope: '', checks: [], notes: '', heights: [], size: '' }); }
    catch (e) { return `<p class="warn">This piece couldn’t be drawn: ${(e as Error).message}</p>`; }
  }, [name, parts]);
  return <div className="design-2d"><div className="design-2d-dwg" dangerouslySetInnerHTML={{ __html: svg }} /></div>;
}
