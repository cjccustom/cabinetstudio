// The design's one tool row and the view's corner cluster (CS-654 W2). Everything that used to float over
// the 3D view (the view tools, the capture buttons and the add toolbar) lives here, so nothing covers the
// model but the four corner buttons. Each control runs the same code as before.
import { useMemo, useState } from 'react';
import { useStore, type ViewMode } from '../store';
import { useNav, zoomStep } from '../three/navigation';
import { useShop, deleteCabinet } from '../shop/shop';
import { presets } from '../model/defaults';
import { wallNames, wallOrder } from '../model/layout';
import type { WallId } from '../model/types';
import { fmt } from '../units';
import { MenuButton, PopButton, type MenuItem } from './Menu';
import { roomItems, targetWall } from './roomItems';
import { addBacksplash, catalogGroups, presetsIn } from './Sidebar';
import { CoverButton, ShotButton } from './Drawings';
import { DesignRenderButton } from './DesignRender';
import { askConfirm } from './Confirm';
import { frameSelection } from './frame';
import { fitPanels, panelLayout, usePrefs } from './workspacePrefs';
import { useDesignUi } from './designUi';
import { action, togglePanel, tooltip } from './actions';

const elevations = wallOrder.map((w) => [`elev-${w}` as ViewMode, wallNames[w].replace(' wall', '')] as const);

export function DesignToolbar({ has3d }: { has3d: boolean }) {
  const view = useStore((s) => s.view);
  return (
    <div className="toolbar" role="toolbar" aria-label="Design tools">
      <PanelToggle side="left" />
      <AddPalette />
      <span className="tool-sep" aria-hidden="true" />
      <ViewGroup />
      {has3d && <span className="tool-sep" aria-hidden="true" />}
      {has3d && <CameraMenu />}
      {has3d && <ShowMenu />}
      {has3d && view !== 'plan' && <CaptureMenu />}
      <span className="spacer" />
      <FocusButton />
      <PanelToggle side="right" />
    </div>
  );
}

/* ---------- Panels and focus mode (W3) ---------- */

function useOpen(side: 'left' | 'right'): boolean {
  const p = usePrefs((x) => x);
  const w = typeof window === 'undefined' ? 1440 : window.innerWidth;
  const l = fitPanels(panelLayout(p, w), w);
  return side === 'left' ? l.leftOpen : l.rightOpen;
}

function PanelToggle({ side }: { side: 'left' | 'right' }) {
  const open = useOpen(side);
  const a = action(side === 'left' ? 'panel:left' : 'panel:right');
  const what = side === 'left' ? 'outline, library and shop standards' : 'the inspector';
  return (
    <button className={`icon-btn panel-toggle ${side}${open ? ' on' : ''}`} aria-pressed={open} aria-label={`${open ? 'Hide' : 'Show'} the ${side} panel (${what})`}
      title={tooltip(a, `${open ? 'Hide' : 'Show'} the ${side} panel: ${what}`)} onClick={() => togglePanel(side)}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" />
        <rect x={side === 'left' ? 2 : 10} y="3" width="4" height="10" fill="currentColor" opacity={open ? 0.9 : 0.25} /></svg>
    </button>
  );
}

function FocusButton() {
  const focus = usePrefs((p) => p.focus);
  return (
    <button className={`focus-btn${focus ? ' on' : ''}`} aria-pressed={focus} title={tooltip(action('view:focus'))} onClick={() => action('view:focus').run({ openDialog: () => undefined, toggleSearch: () => undefined })}>
      {focus ? 'Exit focus' : 'Focus'} <kbd className="kbd-hint">{action('view:focus').keyLabel}</kbd>
    </button>
  );
}

/* ---------- Views: 3D, Plan, Elevation ▾ (keys 1–6) ---------- */

function ViewGroup() {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const elev = elevations.find(([v]) => v === view);
  const items: MenuItem[] = elevations.map(([v, label], i) => ({ id: v, label, checked: view === v, keyLabel: action(`view:${v}`).keyLabel, run: () => setView(v) }));
  return (
    <div className="seg views" role="group" aria-label="View">
      <button aria-pressed={view === '3d'} className={view === '3d' ? 'on' : ''} title={tooltip(action('view:3d'))} onClick={() => setView('3d')}>3D</button>
      <button aria-pressed={view === 'plan'} className={view === 'plan' ? 'on' : ''} title={tooltip(action('view:plan'))} onClick={() => setView('plan')}>Plan</button>
      <MenuButton label={elev ? `${elev[1]} elevation` : 'Elevation'} title="A wall seen straight on (keys 3–6)" items={items} className={`view-elev${elev ? ' on' : ''}`} />
    </div>
  );
}

/* ---------- Camera: orbit or pan, standing in the room, mouse or trackpad ---------- */

function CameraMenu() {
  const nav = useNav();
  const view = useStore((s) => s.view);
  const flat = view !== '3d';
  const items: MenuItem[] = [
    ...(!flat && !nav.walk ? [
      { id: 'orbit', label: 'Orbit: left-drag turns the view', checked: nav.mode === 'orbit', run: () => nav.setMode('orbit') },
      { id: 'pan', label: 'Pan: left-drag slides the view', checked: nav.mode === 'pan', run: () => nav.setMode('pan') },
    ] : []),
    ...(!flat ? [{ id: 'walk', label: nav.walk ? 'Back to overview' : 'Stand in the room', sep: !nav.walk, title: 'Stand in the room at eye height: drag to look around, tap the floor to walk there, tap a cabinet to walk up to it', run: () => nav.setWalk(!nav.walk) }] : []),
    ...(!flat && nav.walk ? [{ id: 'turn', label: 'Turn around', run: nav.turnAround }] : []),
    { id: 'mouse', label: 'Mouse: the wheel zooms toward the cursor', checked: nav.pointer === 'mouse', sep: !flat, run: () => nav.setPointer('mouse', true) },
    { id: 'trackpad', label: 'Trackpad: two-finger swipe pans, pinch zooms', checked: nav.pointer === 'trackpad', run: () => nav.setPointer('trackpad', true) },
  ];
  const label = flat ? 'Camera' : nav.walk ? 'Walking' : nav.mode === 'pan' ? 'Pan' : 'Orbit';
  return <MenuButton label={label} title="How the view moves: orbit or pan, standing in the room, mouse or trackpad" items={items} className="camera-menu" />;
}

/* ---------- Show: what's drawn ---------- */

function ShowMenu() {
  const nav = useNav();
  const view = useStore((s) => s.view);
  const hasCeiling = useStore((s) => !!s.project.ceiling?.on);
  const hasLights = useStore((s) => s.project.cabinets.some((c) => c.lighting?.length));
  const hasFraming = useStore((s) => !!s.project.ceiling?.on || s.project.cabinets.some((c) => c.kind === 'mantel' && !!c.mantel?.chimney));
  const flat = view !== '3d';
  const items: MenuItem[] = [
    ...(!flat ? [{ id: 'walls', label: 'Walls', checked: nav.walls, title: "Hide the room's walls to see the work from any side", run: () => nav.setWalls(!nav.walls) }] : []),
    { id: 'plain', label: 'Plain', checked: nav.plain, title: 'Flat light gray instead of the wood and finish colors, to see the build while you edit (Present and renderings keep the real colors)', run: () => nav.setPlain(!nav.plain) },
    ...(hasCeiling ? [{ id: 'ceiling', label: 'Ceiling', checked: nav.ceiling, run: () => nav.setCeiling(!nav.ceiling) }] : []),
    ...(!flat && hasLights ? [{ id: 'lights', label: 'Lights', checked: nav.lights, title: 'Show the cabinet lighting turned on', run: () => nav.setLights(!nav.lights) }] : []),
    ...(!flat && hasFraming ? [{ id: 'framing', label: 'Framing', checked: nav.framing, title: "Show the framing with the finish off: the fireplace chimney's studs, plates, header and insert platform, and the coffered ceiling's ledgers, backers, rungs and strips", run: () => nav.setFraming(!nav.framing) }] : []),
    ...(!flat ? [{ id: 'open', label: 'Open doors', checked: nav.allOpen, title: 'Open every door and pull out every drawer to show the inside', run: () => nav.setAllOpen(!nav.allOpen) }] : []),
    ...(nav.hidden.length ? [{ id: 'unhide', label: `Show ${nav.hidden.length} hidden`, sep: true, title: 'Show everything hidden in this view', run: nav.showAll }] : []),
  ];
  const n = nav.hidden.length;
  return <MenuButton label={n ? `Show (${n} hidden)` : 'Show'} title="What the view draws: walls, plain colors, ceiling, lights, framing, open doors" items={items} className="show-menu" />;
}

/* ---------- Capture: the view to the drawings, the proposal pictures, a photo render ---------- */

function CaptureMenu() {
  const pop = useDesignUi((s) => s.pop);
  const setPop = useDesignUi((s) => s.setPop);
  return (
    <PopButton label="Capture" title="Use this view: drawing cover, a 3D sheet view, a kept view for the proposal pictures, or a photo render" panelLabel="Capture this view"
      open={pop === 'capture'} setOpen={(o) => setPop(o ? 'capture' : null)} className="capture-menu">
      <div className="capture-list">
        <CoverButton />
        <ShotButton />
        <DesignRenderButton />
      </div>
    </PopButton>
  );
}

/* ---------- The view's corner: zoom, frame, reset ---------- */

export function ViewCorner() {
  const nav = useNav();
  const [msg, setMsg] = useState('');
  return (
    <div className="view-corner" role="toolbar" aria-label="Zoom and frame">
      {!nav.walk && <button className="icon-btn" aria-label="Zoom out" title="Zoom out" onClick={() => zoomStep(false)}>−</button>}
      {!nav.walk && <button className="icon-btn" aria-label="Zoom in" title="Zoom in" onClick={() => zoomStep(true)}>+</button>}
      {!nav.walk && <button className="icon-btn" aria-label="Frame selection" title={tooltip(action('cam:frame'))} onClick={() => { if (!frameSelection()) { setMsg('Nothing to frame'); setTimeout(() => setMsg(''), 1500); } }}>⤢</button>}
      <button className="icon-btn" aria-label="Reset view" title={tooltip(action('cam:reset'))} onClick={nav.reset}>⟲</button>
      {msg && <span className="corner-msg" role="status">{msg}</span>}
    </div>
  );
}

/* ---------- Add ▾: the catalog, my cabinets, room items, furniture and parts, in one compact list ---------- */

interface Entry { id: string; label: string; detail?: string; title?: string; run: (wall: WallId) => void; on?: boolean }
interface Category { id: string; label: string; entries: Entry[]; note?: string }

/** The palette's list: Recent first, then the catalog sections, My cabinets, room items, wall finishes, and the builders (D3). */
function useCategories(): Category[] {
  const mine = useShop((s) => s.cabinets);
  const recent = usePrefs((p) => p.recent);
  // Room items that are turned on show as on (a ceiling, a ladder)
  const onKey = useStore((s) => [s.project.ceiling?.on, s.project.ladder?.on].join());
  return useMemo(() => {
    const st = () => useStore.getState();
    const presetEntry = (p: (typeof presets)[number]): Entry => ({
      id: `preset:${p.id}`, label: p.label, detail: `${fmt(p.width)} × ${fmt(p.height)} × ${fmt(p.depth)}`,
      run: (wall) => st().addFromPreset(p.id, wall),
    });
    const catalog: Category[] = catalogGroups.map((g) => ({ id: g.kind, label: g.title, entries: presetsIn(g).map(presetEntry) }));
    const saved = Object.values(mine).sort((a, b) => a.name.localeCompare(b.name));
    const myCabs: Category = {
      id: 'mine', label: 'My cabinets', note: saved.length ? undefined : 'None saved yet. Pick a cabinet you build often, then press “Save to My cabinets” under its buttons.',
      entries: saved.map((m): Entry => m.assembly ? ({
        id: `mine:${m.id}`, label: m.name, detail: `${m.assembly.cabs.length} cabinets · ${fmt(m.assembly.width)} wide`,
        run: (wall) => { const problem = st().addAssembly(m.assembly!, wall); if (problem) void askConfirm(problem, 'OK'); },
      }) : ({
        id: `mine:${m.id}`, label: m.name, detail: `${fmt(m.cab.width)} × ${fmt(m.cab.height)} × ${fmt(m.cab.depth)}`,
        run: (wall) => { st().addSavedCabinet(m.cab, wall); const id = st().selectedId; if (id) st().edit({ kind: 'cabinet', id }); },
      })),
    };
    const room: Category = {
      id: 'room', label: 'Room items', note: 'Placed on the wall in view, else the picked cabinet’s wall, else the back wall, and opened in the editor.',
      entries: roomItems.map((t): Entry => ({ id: `room:${t.id}`, label: t.label, title: t.title, on: t.on?.(), run: () => t.run() })),
    };
    const finishes: Category = {
      id: 'finish', label: 'Wall finishes',
      entries: [{ id: 'finish:backsplash', label: 'Beadboard backsplash', detail: 'Above the picked cabinet, up to the upper', run: (wall) => addBacksplash(wall) }],
    };
    const builders: Category = {
      id: 'builders', label: 'Furniture & parts', note: 'They open in their own screen under Project; the piece or part stays with this job.',
      entries: [
        { id: 'build:furniture', label: 'Furniture piece…', detail: 'Tables, beds, cases', run: () => st().setMode('furniture') },
        { id: 'build:part', label: 'Custom part…', detail: 'Part builder', run: () => st().setMode('parts') },
      ],
    };
    const all = [...catalog, myCabs, room, finishes, builders];
    const byId = new Map(all.flatMap((c) => c.entries.map((e) => [e.id, e] as const)));
    const recents: Category = { id: 'recent', label: 'Recent', note: recent.length ? undefined : 'What you add from here shows up first next time.', entries: recent.map((id) => byId.get(id)).filter((e): e is Entry => !!e) };
    return [recents, ...all];
  }, [mine, recent, onKey]); // eslint-disable-line react-hooks/exhaustive-deps
}

function AddPalette() {
  const pop = useDesignUi((s) => s.pop);
  const setPop = useDesignUi((s) => s.setPop);
  const open = pop === 'add';
  const cats = useCategories();
  const catId = usePrefs((p) => p.addCategory);
  const recent = usePrefs((p) => p.recent);
  const [q, setQ] = useState('');
  const [wall, setWall] = useState<WallId | null>(null);
  const goesTo = wall ?? targetWall();
  const cat = cats.find((c) => c.id === catId) ?? cats[0];
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length
    ? [...new Map(cats.slice(1).flatMap((c) => c.entries.map((e) => [e.id, { e, c }] as const))).values()]
      .filter(({ e, c }) => words.every((w) => `${e.label} ${e.detail ?? ''} ${c.label}`.toLowerCase().includes(w)))
    : null;
  const shown = found ? found.map((x) => x.e) : cat.entries;
  const add = (e: Entry) => {
    e.run(goesTo);
    usePrefs.getState().setPrefs({ recent: [e.id, ...recent.filter((x) => x !== e.id)].slice(0, 8) });
    setPop(null);
    setQ('');
  };
  return (
    <PopButton label="Add" keyLabel={action('add:palette').keyLabel} title={tooltip(action('add:palette'))} panelLabel="Add to the design" open={open}
      setOpen={(o) => { setPop(o ? 'add' : null); if (o) setWall(null); }} className="add-menu">
      <div className="add-pal">
        <input className="add-q" type="search" placeholder="Find: base 30, sink, island, ladder…" aria-label="Find something to add" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && shown[0]) { e.preventDefault(); add(shown[0]); }
            if (e.key === 'ArrowDown') { e.preventDefault(); (e.currentTarget.closest('.add-pal')?.querySelector('.add-list button') as HTMLElement | null)?.focus(); }
          }} />
        <div className="add-body">
          {!found && (
            <div className="add-cats" role="tablist" aria-label="Categories" aria-orientation="vertical">
              {cats.map((c) => (
                <button key={c.id} role="tab" aria-selected={c.id === cat.id} className={c.id === cat.id ? 'on' : ''} onClick={() => usePrefs.getState().setPrefs({ addCategory: c.id })}>
                  {c.label}{c.id !== 'recent' && c.id !== 'builders' && c.id !== 'finish' && <span className="muted"> {c.entries.length}</span>}
                </button>
              ))}
            </div>
          )}
          <div className="add-list" role="list" aria-label={found ? 'Found' : cat.label}
            onKeyDown={(e) => {
              const list = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
              const at = list.indexOf(document.activeElement as HTMLButtonElement);
              if (e.key === 'ArrowDown') { e.preventDefault(); list[Math.min(list.length - 1, at + 1)]?.focus(); }
              if (e.key === 'ArrowUp') { e.preventDefault(); if (at <= 0) (e.currentTarget.closest('.add-pal')?.querySelector('.add-q') as HTMLElement | null)?.focus(); else list[at - 1]?.focus(); }
            }}>
            {!found && cat.note && <p className="hint">{cat.note}</p>}
            {shown.map((e) => (
              <div key={e.id} role="listitem" className="add-row">
                <button className={e.on ? 'on' : ''} title={e.title} onClick={() => add(e)}>
                  <span>{e.label}{e.on ? ' ✓' : ''}</span>
                  {e.detail && <span className="muted mono">{e.detail}</span>}
                </button>
                {cat.id === 'mine' && !found && e.id.startsWith('mine:') && (
                  <button className="mini danger" aria-label={`Delete ${e.label} from My cabinets`} onClick={async () => { if (await askConfirm(`Delete “${e.label}” from My cabinets? Jobs already using it keep their cabinets.`, 'Delete')) void deleteCabinet(e.id.slice(5)); }}>×</button>
                )}
              </div>
            ))}
            {found && !found.length && <p className="hint">Nothing matches “{q}”.</p>}
          </div>
        </div>
        <label className="add-foot">
          Cabinets go to
          <select value={goesTo} onChange={(e) => setWall(e.target.value as WallId)}>
            {wallOrder.map((w) => <option key={w} value={w}>{wallNames[w]}</option>)}
          </select>
          <span className="muted">first open spot; corners take a free corner</span>
        </label>
      </div>
    </PopButton>
  );
}
