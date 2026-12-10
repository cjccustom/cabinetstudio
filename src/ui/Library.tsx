// The component library (CS-654 W5): the catalog, My cabinets (the shop's reusable cabinets and assemblies)
// and wall finishes, as compact rows in the Design screen's left panel. A search finds across all of them; each
// group folds (kept per device); "Adds to" says which wall a cabinet goes on, or follows the elevation on
// screen. The Add palette (A) offers the same catalog from the tool row.
import { useMemo, useState } from 'react';
import { useStore, type ViewMode } from '../store';
import { useShop, deleteCabinet } from '../shop/shop';
import { wallNames, wallOrder } from '../model/layout';
import type { Cabinet, WallId } from '../model/types';
import { fmt } from '../units';
import { askConfirm } from './Confirm';
import { addBacksplash, AssemblyGlyph, catalogGroups, PresetGlyph, presetsIn } from './Sidebar';
import { SectionHost } from './InspectorSection';
import { Section } from './fields';
import { usePrefs } from './workspacePrefs';
import { saveToMine } from './mine';

/** The wall a library cabinet goes on: the one chosen, else the elevation on screen, else the back wall. */
export const libraryWall = (choice: ReturnType<typeof usePrefs.getState>['libWall'], view: ViewMode): WallId =>
  choice !== 'auto' ? choice : view.startsWith('elev-') ? (view.slice(5) as WallId) : 'back';

const has = (q: string, ...text: string[]) => { const t = text.join(' ').toLowerCase(); return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w)); };

export function Library() {
  const view = useStore((s) => s.view);
  const addPreset = useStore((s) => s.addFromPreset);
  const choice = usePrefs((p) => p.libWall);
  const wall = libraryWall(choice, view);
  const [q, setQ] = useState('');
  const groups = useMemo(() => catalogGroups.map((g) => ({ g, items: presetsIn(g).filter((p) => !q || has(q, p.label, g.title, p.kind)) })), [q]);
  const found = groups.reduce((n, x) => n + x.items.length, 0);
  return (
    <div className="library">
      <div className="ol-tools">
        <input type="search" className="ol-search" placeholder="Find a cabinet, shelf, mantel…" aria-label="Find in the library" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); } }} />
        <label className="lib-wall" htmlFor="lib-wall">
          <span>Adds to</span>
          <select id="lib-wall" value={choice} onChange={(e) => usePrefs.getState().setPrefs({ libWall: e.target.value as typeof choice })}>
            <option value="auto">{view.startsWith('elev-') ? `Wall in view (${wallNames[wall].replace(/ wall$/, '')})` : 'Wall in view, else back'}</option>
            {wallOrder.map((w) => <option key={w} value={w}>{wallNames[w]}</option>)}
          </select>
        </label>
        <p className="hint">A cabinet goes in the first open spot on that wall; a corner cabinet in whichever corner of it is free.</p>
      </div>
      <SectionHost.Provider value={{ prefix: 'lib' }}>
        <MyCabinets wall={wall} q={q} />
        {groups.filter((x) => x.items.length).map(({ g, items }) => (
          <Section key={g.kind} title={g.title}>
            <div className="lib compact">
              {items.map((p) => (
                <button key={p.id} className="lib-item" onClick={() => addPreset(p.id, wall)} title={`Add to the ${wallNames[wall].toLowerCase()}`}>
                  <PresetGlyph rows={p.rows().map((r) => ({ type: r.type, doors: r.doors, h: r.height }))} w={p.width} h={p.height} kind={p.kind} />
                  <span className="lib-text">
                    <span>{p.label}</span>
                    <span className="muted mono">{fmt(p.width)} × {fmt(p.height)} × {fmt(p.depth)}</span>
                  </span>
                </button>
              ))}
            </div>
          </Section>
        ))}
        {(!q || has(q, 'beadboard backsplash wall finishes')) && (
          <Section title="Wall finishes">
            <div className="lib compact">
              <button className="lib-item" onClick={() => addBacksplash(wall)}>
                <svg className="glyph" width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
                  <rect x="6" y="10" width="32" height="24" className="g-frame" />
                  {[10, 14, 18, 22, 26, 30, 34].map((x) => <line key={x} x1={x} x2={x} y1="10" y2="34" className="g-bead" />)}
                  <rect x="5" y="8" width="34" height="3" className="g-door" />
                </svg>
                <span className="lib-text">
                  <span>Beadboard backsplash</span>
                  <span className="muted">Above the selected cabinet, up to the upper</span>
                </span>
              </button>
            </div>
          </Section>
        )}
      </SectionHost.Provider>
      {q && !found && !has(q, 'beadboard backsplash wall finishes') && <p className="hint">Nothing in the library called “{q}”. The Add palette (A) also has room items, furniture and parts.</p>}
    </div>
  );
}

/** The shop's own saved cabinets: reusable across jobs. Saved from the inspector, the right-click menu, or here. */
function MyCabinets({ wall, q }: { wall: WallId; q: string }) {
  const mine = useShop((s) => s.cabinets);
  const pickedCab = useStore((s) => (s.selectedId && !s.group.length ? s.project.cabinets.find((c) => c.id === s.selectedId) ?? null : null));
  const [msg, setMsg] = useState('');
  const list = Object.values(mine).sort((a, b) => a.name.localeCompare(b.name)).filter((m) => !q || has(q, m.name, 'my cabinets', m.cab?.kind ?? ''));
  const all = Object.keys(mine).length;
  if (q && !list.length) return null;
  const add = (cab: Cabinet) => {
    const st = useStore.getState();
    st.addSavedCabinet(cab, wall);
    const id = useStore.getState().selectedId;
    if (id) st.edit({ kind: 'cabinet', id });
  };
  return (
    <Section title={`My cabinets${all ? ` (${all})` : ''}`}>
      {!all && <p className="hint">None saved yet. Pick a cabinet you build often, then “Save to My cabinets” (here, under its buttons, or right-click it). It keeps everything: rows, rails, toe kick, shelves, construction.</p>}
      {pickedCab && (
        <div className="order-actions">
          <button className="mini" onClick={async () => { const n = await saveToMine(pickedCab); if (n) setMsg(`Saved ${pickedCab.name} as “${n}”.`); }}>Save {pickedCab.name} to My cabinets…</button>
        </div>
      )}
      {msg && <p className="ok" role="status">{msg}</p>}
      <div className="lib compact">
        {list.map((m) => (
          <div key={m.id} className="lib-row">
            {m.assembly ? (
              <button className="lib-item" onClick={() => { const problem = useStore.getState().addAssembly(m.assembly!, wall); if (problem) void askConfirm(problem, 'OK'); }}>
                <AssemblyGlyph a={m.assembly} />
                <span className="lib-text">
                  <span>{m.name}</span>
                  <span className="muted mono">{m.assembly.cabs.length} cabinets · {fmt(m.assembly.width)} wide</span>
                </span>
              </button>
            ) : (
              <button className="lib-item" onClick={() => add(m.cab)}>
                <PresetGlyph rows={m.cab.rows.map((r) => ({ type: r.type, doors: r.doors, h: r.height }))} w={m.cab.width} h={m.cab.height} kind={m.cab.kind} />
                <span className="lib-text">
                  <span>{m.name}</span>
                  <span className="muted mono">{fmt(m.cab.width)} × {fmt(m.cab.height)} × {fmt(m.cab.depth)}</span>
                </span>
              </button>
            )}
            <button className="mini danger" aria-label={`Delete ${m.name} from My cabinets`} onClick={async () => { if (await askConfirm(`Delete “${m.name}” from My cabinets? Jobs already using it keep their cabinets.`, 'Delete')) void deleteCabinet(m.id); }}>×</button>
          </div>
        ))}
      </div>
    </Section>
  );
}
