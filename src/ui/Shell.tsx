// The application shell (CS-654 W1): the workspace rail on the left, and in the one-row header the job,
// room and alternative, the open workspace's stages, the save status, undo/redo, search and the File menu.
import { BUILD, buildLine } from '../buildInfo';
import { storageReport } from '../artifactSave';

/** File › Storage check, shown in the page: a native alert from a cross-site frame isn't reliably shown by Safari. */
function StorageCheck({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<[string, string][] | null>(null);
  useEffect(() => {
    const say = (v: unknown) => (v === true ? 'yes' : v === false ? 'no' : v == null ? 'unknown' : String(v));
    void storageReport().then((r) => setRows(Object.entries(r).map(([k, v]) => [k, say(v)])), () => setRows([['Storage check', 'couldn’t be read']]));
  }, []);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal storage-report" role="dialog" aria-modal="true" aria-labelledby="sc-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="sc-title">Storage check</h2>
        <p className="muted">{buildLine()} · yes/no facts only, no design content</p>
        {rows ? <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd data-fact={k}>{v}</dd></div>)}</dl> : <p className="muted">Checking…</p>}
        <div className="row"><span className="spacer" /><button className="primary" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
import { useEffect, useState, type ReactNode } from 'react';
import { useExchangeFlag } from '../exchange/flag';
import { useStore } from '../store';
import { usePrefs } from './workspacePrefs';
import { entryMode, workspaceOf, workspaces, type WorkspaceId } from './workspaceRoutes';
import { action, keyText, tooltip, type ActionContext } from './actions';
import { MenuButton } from './Menu';
import { ShopPanel } from './Sidebar';

const icons: Record<WorkspaceId, ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9H5v-9" />,
  clients: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-4 3.4-6 6.5-6s5.7 2 6.5 6M16 4.5a3.5 3.5 0 010 7M18 14c2 .7 3.2 2.6 3.5 6" /></>,
  project: <><rect x="3" y="4" width="18" height="16" rx="1.5" /><path d="M3 12h18M12 4v16" /></>,
  shop: <path d="M4 20V9l8-5 8 5v11M9 20v-6h6v6" />,
  business: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
};

export function Rail() {
  const mode = useStore((s) => s.mode);
  const current = workspaceOf(mode).id;
  const go = (id: WorkspaceId) => {
    const ws = workspaces.find((w) => w.id === id)!;
    useStore.getState().setMode(entryMode(ws, usePrefs.getState().lastStage));
  };
  const item = (id: WorkspaceId) => {
    const ws = workspaces.find((w) => w.id === id)!;
    return (
      <button key={id} className={current === id ? 'on' : ''} aria-current={current === id ? 'page' : undefined} title={ws.title}
        data-ws={id} data-modes={ws.stages.map((s) => s.mode).join(' ')} onClick={() => go(id)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{icons[id]}</svg>
        <span>{ws.label}</span>
      </button>
    );
  };
  return (
    <nav className="rail" aria-label="Workspaces">
      <span className="mark rail-mark" aria-hidden="true" />
      {(['home', 'clients', 'project', 'shop', 'business'] as WorkspaceId[]).map(item)}
      <span className="rail-grow" />
      {item('settings')}
    </nav>
  );
}

/** The stages of the open workspace, as tabs (none for a one-screen workspace). */
export function StageTabs() {
  const mode = useStore((s) => s.mode);
  const ws = workspaceOf(mode);
  if (ws.stages.length < 2) return <span className="ws-title">{ws.label}</span>;
  return (
    <div className="seg stages" role="tablist" aria-label={`${ws.label} stages`}>
      {ws.stages.map((s) => (
        <button key={s.mode} role="tab" data-mode={s.mode} aria-selected={mode === s.mode} className={mode === s.mode ? 'on' : ''} title={s.title}
          onClick={() => useStore.getState().setMode(s.mode)}>{s.label}</button>
      ))}
    </div>
  );
}

export function FileMenu({ ctx }: { ctx: ActionContext }) {
  const [checking, setChecking] = useState(false);
  const items = ['act:file', 'act:save', 'act:new', 'act:present', 'act:keys'].map((id, i) => {
    const a = action(id);
    return { id, label: a.label, keyLabel: a.keyLabel && keyText(a.keyLabel), title: tooltip(a), sep: i === 3 || i === 4, run: () => a.run(ctx) };
  });
  return <><MenuButton label="File" title="Project file, save to Dropbox, new job, present, keyboard shortcuts" items={items} align="right" className="file-menu"
    footer={<>
      <span className="build-line" data-channel={BUILD.channel} data-commit={BUILD.commit} title={`Cabinet Studio, branch ${BUILD.branch}`}>{buildLine()}</span>
      <button className="mini storage-check" title="Where this design is kept, as yes/no facts (no design content). Useful before and after quitting the browser." onClick={() => setChecking(true)}>Storage check</button>
    </>} />{checking && <StorageCheck onClose={() => setChecking(false)} />}</>;
}

export function SearchButton({ ctx }: { ctx: ActionContext }) {
  return (
    <button className="search-btn" title={tooltip(action('act:search'))} onClick={() => action('act:search').run(ctx)}>
      <span>Search or run…</span><kbd>⌘K</kbd>
    </button>
  );
}

/** Settings: the shop standards (how this job's cabinets are built) and this device's layout. */
export function SettingsPage() {
  const name = useStore((s) => s.project.name);
  const reset = usePrefs((p) => p.resetPrefs);
  const showPrice = usePrefs((p) => p.showPrice);
  const exchange = useExchangeFlag((f) => f.on);
  return (
    <main className="stage settings-stage">
      <div className="settings-col">
        <h2>Shop standards</h2>
        <p className="hint">These are saved with the job on screen ({name}): every cabinet and part size in it comes from them. They are also in Design’s left panel.</p>
        <ShopPanel />
        <h2>Layout on this device</h2>
        <p className="hint">Panel widths, which panels are open, focus mode and the last screen of each workspace are kept in this browser only, never in a project file.</p>
        <label className="check-inline">
          <input type="checkbox" checked={showPrice} onChange={(e) => usePrefs.getState().setPrefs({ showPrice: e.target.checked })} />
          Show the estimate total in Design’s status bar (this device only; never shown in Present or a meeting)
        </label>
        <button onClick={reset}>Reset layout</button>
        <h2>Features on this device</h2>
        <label className="check-inline">
          <input type="checkbox" checked={exchange} onChange={(e) => useExchangeFlag.getState().set(e.target.checked)} />
          Consultation exchange (preview): bind rooms to the mobile exchange and review visits in Clients › the job. Read-only; approvals stay in Cabinet Studio Exchange on the Mac. Leave off until the physical commissioning with the iPhone and iPad is accepted.
        </label>
      </div>
    </main>
  );
}
