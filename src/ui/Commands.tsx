// Command search (⌘K, or Ctrl+K): type a few letters to add a cabinet from the presets, My cabinets or
// an assembly, go to a tab or a view, pick a wall's cabinets, or run an action. Starred entries come
// first every time (favorites, kept on this device). Nothing new on the toolbar: the same keyboard habit
// as undo (⌘Z) and duplicate (⌘D).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type ViewMode } from '../store';
import { presets } from '../model/defaults';
import { useShop } from '../shop/shop';
import { wallNames } from '../model/layout';
import { addAlt } from '../model/alternatives';
import type { WallId } from '../model/types';
import { saveToDropbox } from './Clients';

export interface Command { id: string; label: string; group: string; keywords?: string; run: () => void }
const FAV_KEY = 'cabinet-studio.favorites.v1';
const readFavs = (): string[] => { try { return JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]') as string[]; } catch { return []; } };

/** Every word typed appears somewhere in the label, its group or its keywords. */
export function matches(c: Pick<Command, 'label' | 'group' | 'keywords'>, q: string): boolean {
  const hay = `${c.label} ${c.group} ${c.keywords ?? ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

/** Favorites first, then the order given; at most `limit`. */
export function ranked<T extends { id: string }>(list: T[], favs: string[], limit = 40): T[] {
  return [...list.filter((c) => favs.includes(c.id)), ...list.filter((c) => !favs.includes(c.id))].slice(0, limit);
}

function useCommands(close: () => void, openFile: () => void): Command[] {
  const project = useStore((s) => s.project);
  const saved = useShop((s) => s.cabinets);
  return useMemo(() => {
    const st = () => useStore.getState();
    // New cabinets go on the wall of the cabinet picked, else the back wall
    const wall = (): WallId => st().project.cabinets.find((c) => c.id === st().selectedId)?.wall ?? 'back';
    const done = (fn: () => void) => () => { fn(); close(); };
    const tabs: [string, Parameters<ReturnType<typeof useStore.getState>['setMode']>[0]][] = [['Dashboard', 'dash'], ['Clients', 'clients'], ['Design', 'design'], ['Sheet cutlist', 'cutlist'], ['Solid wood', 'faceframe'], ['Quote', 'quote'], ['Drawings', 'drawings'], ['Rendering', 'render'], ['Part builder', 'parts'], ['Furniture builder', 'furniture'], ['Job & clock', 'job'], ['Money', 'money'], ['Business', 'biz']];
    const views: [string, ViewMode][] = [['3D', '3d'], ['Plan', 'plan'], ['Back wall elevation', 'elev-back'], ['Left wall elevation', 'elev-left'], ['Right wall elevation', 'elev-right'], ['Front wall elevation', 'elev-front']];
    const walls = (['back', 'left', 'right', 'front'] as WallId[]).filter((w) => project.cabinets.some((c) => c.wall === w));
    return [
      ...presets.map((p) => ({ id: `preset:${p.id}`, label: `Add ${p.label}`, group: 'Cabinet', keywords: `${p.kind} ${p.width}`, run: done(() => { st().setMode('design'); st().addFromPreset(p.id, wall()); }) })),
      ...Object.values(saved).map((m) => m.assembly
        ? { id: `asm:${m.id}`, label: `Add ${m.name}`, group: 'Assembly (My cabinets)', keywords: 'assembly', run: done(() => { st().setMode('design'); const problem = st().addAssembly(m.assembly!, wall()); if (problem) window.alert(problem); }) }
        : { id: `mine:${m.id}`, label: `Add ${m.name}`, group: 'My cabinets', keywords: m.cab.kind, run: done(() => { st().setMode('design'); st().addSavedCabinet(m.cab, wall()); }) }),
      ...tabs.map(([label, mode]) => ({ id: `tab:${mode}`, label: `Go to ${label}`, group: 'Tab', run: done(() => st().setMode(mode)) })),
      ...views.map(([label, v]) => ({ id: `view:${v}`, label: `Show ${label}`, group: 'View', run: done(() => { st().setMode('design'); st().setView(v); }) })),
      ...walls.map((w) => ({ id: `pick:${w}`, label: `Pick everything on the ${wallNames[w].toLowerCase()}`, group: 'Pick', keywords: 'select group', run: done(() => { st().setMode('design'); st().selectWall(w); }) })),
      { id: 'act:undo', label: 'Undo', group: 'Action', keywords: '⌘Z', run: done(() => st().undo()) },
      { id: 'act:redo', label: 'Redo', group: 'Action', keywords: '⇧⌘Z', run: done(() => st().redo()) },
      { id: 'act:save', label: 'Save to Dropbox', group: 'Action', run: done(() => void saveToDropbox()) },
      { id: 'act:file', label: 'Project file (copy, open, recovery copies)', group: 'Action', keywords: 'backup snapshot', run: done(openFile) },
      { id: 'act:present', label: 'Present to the client', group: 'Action', run: done(() => st().setPresent(true)) },
      { id: 'act:alt', label: 'New design alternative (a copy of this one)', group: 'Action', keywords: 'option version', run: done(() => { const n = window.prompt('Name the new alternative:'); if (n != null) st().commit((p) => addAlt(p, n)); }) },
    ];
  }, [project.cabinets, saved, close, openFile]);
}

export function CommandSearch({ open, onClose, openFile }: { open: boolean; onClose: () => void; openFile: () => void }) {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const [favs, setFavs] = useState<string[]>(readFavs);
  const input = useRef<HTMLInputElement>(null);
  const all = useCommands(onClose, openFile);
  const shown = useMemo(() => ranked(all.filter((c) => matches(c, q)), favs), [all, q, favs]);
  useEffect(() => { if (open) { setQ(''); setAt(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);
  useEffect(() => setAt(0), [q]);
  if (!open) return null;
  const star = (id: string) => setFavs((f) => { const n = f.includes(id) ? f.filter((x) => x !== id) : [...f, id]; try { localStorage.setItem(FAV_KEY, JSON.stringify(n)); } catch { /* this device only */ } return n; });
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal cmd" role="dialog" aria-modal="true" aria-label="Command search" onClick={(e) => e.stopPropagation()}>
        <input ref={input} className="cmd-q" placeholder="Add a cabinet, go to a tab, run an action…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(shown.length - 1, i + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
            else if (e.key === 'Enter' && shown[at]) shown[at].run();
          }} />
        <ul className="cmd-list" role="listbox">
          {shown.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === at} className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)}>
              <button className="cmd-run" onClick={c.run}><span>{c.label}</span> <span className="muted">{c.group}</span></button>
              <button className="cmd-star" aria-label={favs.includes(c.id) ? `Unstar ${c.label}` : `Star ${c.label}`} title="Starred ones come first" onClick={() => star(c.id)}>{favs.includes(c.id) ? '★' : '☆'}</button>
            </li>
          ))}
          {!shown.length && <li className="muted">Nothing matches “{q}”.</li>}
        </ul>
        <p className="hint">⌘K or Ctrl+K opens this. ↑↓ to choose, Enter to run, ☆ to keep one at the top.</p>
      </div>
    </div>
  );
}
