import { FurnitureBuilder } from './ui/FurnitureBuilder';
import { roomProjects } from './model/rooms';
import { RoomTabs } from './ui/RoomTabs';
import { CoverButton, ShotButton, DrawingsMain, DrawingsPanel, DrawingsSide } from './ui/Drawings';
import { ConfirmHost } from './ui/Confirm';
import { ClientMain, ClientPanel, ClientsSide } from './ui/Clients';
import { ViewTools, navHint } from './ui/ViewTools';
import { useNav } from './three/navigation';
import { DesignRenderButton } from './ui/DesignRender';
import { RenderInputs, RenderSide, RenderStage } from './ui/Rendering';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { startShop } from './shop/shop';
import { freeStanding, picked, useStore, type ViewMode } from './store';
import { shiftInRoom, wallAxes } from './model/layout';
import type { WallId } from './model/types';
import { GroupPanel } from './ui/GroupPanel';
import { Scene } from './three/Scene';
import { Design2D, Viewport3D } from './ui/Viewport';
import { useGraphics } from './graphics';
import { Sidebar } from './ui/Sidebar';
import { Inspector } from './ui/Inspector';
import { Editor } from './ui/Editor';
import { AddToolbar } from './ui/AddToolbar';
import { OrderList, PartsTable } from './ui/PartsTable';
import { ReleasePanel } from './ui/Release';
import { SaveStatus } from './ui/SaveStatus';
import { AltTabs } from './ui/AltTabs';
import { CommandSearch } from './ui/Commands';
import { DashMain, DashSide } from './ui/Dashboard';
import { startAutoTrack } from './shop/autoTrack';
import { BizMain, BizSide } from './ui/Business';
import { EagleRequests } from './ui/EagleRequests';
import { MoneyMain, MoneySide } from './ui/Money';
import { HardwareOrder } from './ui/HardwareOrder';
import { LightingOrder } from './ui/LightingOrder';
import { JobClock, JobMain, JobSide } from './ui/Job';
import { openingIssues } from './model/room';
import { ladderIssues } from './model/ladder';
import { cabinetChecksCached } from './model/validate';
import { doorSwingIssues } from './model/doorSwing';
import { ProjectDialog } from './ui/ProjectDialog';
import { PartBuilder } from './ui/PartBuilder';
import { DrawerCalculator } from './ui/DrawerCalculator';
import { PanelInspector } from './ui/PanelInspector';
import { BeadboardOrder } from './ui/BeadboardOrder';
import { DoorOrderList, MoldingOrder } from './ui/MoldingOrder';
import { QuoteBreakdown, QuoteInputs, QuoteSummary } from './ui/Quote';
import { CutlistInputs, CutlistLayouts, CutlistSummary } from './ui/Cutlist';
import { FaceFrameBreakdown, FaceFrameInputs, FaceFrameSummary } from './ui/FaceFrames';
import { findIssues, wallNames, wallOrder, type Issue } from './model/layout';
import { sampleProject } from './model/defaults';
import { Present } from './ui/Present';
import { Meeting } from './ui/Meeting';

const views: { v: ViewMode; label: string }[] = [
  { v: '3d', label: '3D' },
  { v: 'plan', label: 'Plan' },
  ...wallOrder.map((w) => ({ v: `elev-${w}` as ViewMode, label: wallNames[w].replace(' wall', '') })),
];

export default function App() {
  const has3d = useGraphics().mode === '3d';
  // The shop's shared data (machine, work-at-height prices, saved cabinets...) from the start, whatever tab opens first
  useEffect(() => { void startShop(); startAutoTrack(); }, []);
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedId);
  const view = useStore((s) => s.view);
  const nav = useNav();
  const setView = useStore((s) => s.setView);
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const [panel, setPanel] = useState<'cabinet' | 'cutlist' | 'order'>('cabinet');
  // The sidebar shows the everyday settings; everything else is a double-click away, unless asked for here
  const [sidebarAll, setSidebarAllState] = useState(() => { try { return localStorage.getItem('cabinet-studio.sidebarAll') === '1'; } catch { return false; } });
  const setSidebarAll = (v: boolean) => { setSidebarAllState(v); try { localStorage.setItem('cabinet-studio.sidebarAll', v ? '1' : '0'); } catch { /* storage blocked */ } };
  const [dialog, setDialog] = useState<null | 'file' | 'new' | 'drawer'>(null);
  // Command search: ⌘K or Ctrl+K anywhere
  const [cmdOpen, setCmdOpen] = useState(false);
  const closeCmd = useCallback(() => setCmdOpen(false), []);
  const openFileCmd = useCallback(() => setDialog('file'), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdOpen((o) => !o); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const issues = useMemo((): Issue[] => [
    // Sizes that can't be built come first: they hold back the orders and the CNC files
    ...project.cabinets.flatMap((c) => cabinetChecksCached(project, c)).map((x) => ({ cabinetId: x.cabinetId!, message: x.level === 'block' ? `Can’t be ordered: ${x.message}` : x.message })),
    ...findIssues(project.room, project.cabinets, project.settings), ...openingIssues(project), ...ladderIssues(project), ...doorSwingIssues(project)], [project]);
  const issueIds = useMemo(() => new Set(issues.map((i) => i.cabinetId)), [issues]);
  const summary = issues.filter((i) => !i.echo).map((i) => i.message);
  const selectedPanel = (project.panels ?? []).find((w) => w.id === selectedId) ?? null;
  const selected = project.cabinets.find((c) => c.id === selectedId) ?? null;
  const groupCount = picked({ selectedId, group: useStore((s) => s.group) }).length;

  useEffect(() => { if (selectedId) setPanel('cabinet'); }, [selectedId]);
  useKeyboard();
  const present = useStore((s) => s.present);
  const meeting = useStore((s) => s.meeting);
  if (meeting) return <Meeting />;
  if (present) return <Present />;

  return (
    <div className={`app mode-${mode}`}>
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true" />
          <span className="brand-name" title={`Build ${__BUILD__}`}>Cabinet Studio</span>
          <span className="job">{project.name}</span>
          <RoomTabs />
          <AltTabs />
        </div>
        <div className="seg mode" role="tablist" aria-label="Workspace">
          <button role="tab" aria-selected={mode === 'dash'} className={mode === 'dash' ? 'on' : ''} onClick={() => setMode('dash')}>Dashboard</button>
          <button role="tab" aria-selected={mode === 'clients'} className={mode === 'clients' ? 'on' : ''} onClick={() => setMode('clients')}>Clients</button>
          <button role="tab" aria-selected={mode === 'design'} className={mode === 'design' ? 'on' : ''} onClick={() => setMode('design')}>Design</button>
          <button role="tab" aria-selected={mode === 'cutlist'} className={mode === 'cutlist' ? 'on' : ''} onClick={() => setMode('cutlist')}>Sheet cutlist</button>
          <button role="tab" aria-selected={mode === 'faceframe'} className={mode === 'faceframe' ? 'on' : ''} onClick={() => setMode('faceframe')}>Solid wood</button>
          <button role="tab" aria-selected={mode === 'quote'} className={mode === 'quote' ? 'on' : ''} onClick={() => setMode('quote')}>Quote</button>
          <button role="tab" aria-selected={mode === 'drawings'} className={mode === 'drawings' ? 'on' : ''} onClick={() => setMode('drawings')}>Drawings</button>
          <button role="tab" aria-selected={mode === 'render'} className={mode === 'render' ? 'on' : ''} onClick={() => setMode('render')}>Rendering</button>
          <button role="tab" aria-selected={mode === 'parts'} className={mode === 'parts' ? 'on' : ''} onClick={() => setMode('parts')}>Part builder</button>
          <button role="tab" aria-selected={mode === 'furniture'} className={mode === 'furniture' ? 'on' : ''} onClick={() => setMode('furniture')}>Furniture builder</button>
          <button role="tab" aria-selected={mode === 'job'} className={mode === 'job' ? 'on' : ''} onClick={() => setMode('job')}>Job & clock</button>
          <button role="tab" aria-selected={mode === 'money'} className={mode === 'money' ? 'on' : ''} onClick={() => setMode('money')}>Money</button>
          <button role="tab" aria-selected={mode === 'biz'} className={mode === 'biz' ? 'on' : ''} onClick={() => setMode('biz')}>Business</button>
        </div>
        {mode === 'design' && <div className="seg views" role="tablist" aria-label="View">
          {views.map((v, i) => (
            <button key={v.v} role="tab" aria-selected={view === v.v} className={`${view === v.v ? 'on' : ''}${i === 2 ? ' sep' : ''}`} onClick={() => setView(v.v)}>
              {v.label}
            </button>
          ))}
        </div>}
        <div className="actions">
          <SaveStatus />
          <button onClick={undo} disabled={!canUndo} title="Undo (⌘Z)">Undo</button>
          <button onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z)">Redo</button>
          <button onClick={() => useStore.getState().setPresent(true)} title="Show the customer the 3D and elevations, full screen, without the shop side">Present</button>
          <button onClick={() => setDialog('file')}>Project file</button>
          <button onClick={() => setDialog('new')}>New</button>
        </div>
      </header>

      {mode === 'parts' ? (
        <PartBuilder />
      ) : mode === 'furniture' ? (
        <FurnitureBuilder />
      ) : mode === 'cutlist' ? (
        <>
          <CutlistInputs />
          <CutlistLayouts />
          <CutlistSummary />
        </>
      ) : mode === 'job' ? (
        <>
          <JobClock />
          <JobMain />
          <JobSide />
        </>
      ) : mode === 'dash' ? (
        <>
          <DashSide />
          <DashMain />
        </>
      ) : mode === 'biz' ? (
        <>
          <BizSide />
          <BizMain />
        </>
      ) : mode === 'money' ? (
        <>
          <MoneySide />
          <MoneyMain />
        </>
      ) : mode === 'clients' ? (
        <>
          <ClientsSide />
          <ClientMain />
          <ClientPanel />
        </>
      ) : mode === 'drawings' ? (
        <>
          <DrawingsSide />
          <DrawingsMain />
          <DrawingsPanel />
        </>
      ) : mode === 'render' ? (
        <>
          <RenderInputs />
          <RenderStage />
          <RenderSide />
        </>
      ) : mode === 'quote' ? (
        <>
          <QuoteInputs />
          <QuoteBreakdown />
          <QuoteSummary />
        </>
      ) : mode === 'faceframe' ? (
        <>
          <FaceFrameInputs />
          <FaceFrameBreakdown />
          <FaceFrameSummary />
        </>
      ) : (
      <>
      <Sidebar />

      <main className="stage">
        <div className="view-caption">
          {view === 'plan' ? 'Plan view · back wall at top · ' : view === '3d' ? '' : `${wallNames[view.slice(5) as keyof typeof wallNames]} elevation · `}{has3d ? navHint(view, nav.pointer, nav.mode, nav.walk) : ''}
        </div>
        <Viewport3D what="Showing the design" fallback={<Design2D view={view} />}><Scene issueIds={issueIds} /></Viewport3D>
        <div className="render-view">{has3d && <ViewTools />}{view !== 'plan' && has3d && <CoverButton />}{view !== 'plan' && has3d && <ShotButton />}{view !== 'plan' && has3d && <DesignRenderButton />}</div>
        <AddToolbar />
        {issues.length > 0 && (
          <div className="issue-bar" role="status">
            <strong>{summary.length} layout issue{summary.length > 1 ? 's' : ''}</strong>
            <span>{summary.slice(0, 3).join(' · ')}{summary.length > 3 ? ' …' : ''}</span>
          </div>
        )}
      </main>

      <aside className="panel">
        <nav className="tabs" role="tablist">
          <button role="tab" aria-selected={panel === 'cabinet'} className={panel === 'cabinet' ? 'on' : ''} onClick={() => setPanel('cabinet')}>Cabinet</button>
          <button role="tab" aria-selected={panel === 'cutlist'} className={panel === 'cutlist' ? 'on' : ''} onClick={() => setPanel('cutlist')}>Cut list</button>
          <button role="tab" aria-selected={panel === 'order'} className={panel === 'order' ? 'on' : ''} onClick={() => setPanel('order')}>Orders</button>
        </nav>
        <div className="panel-body">
          {panel === 'cabinet' && selectedPanel && <PanelInspector key={selectedPanel.id} panel={selectedPanel} />}
          {panel === 'cabinet' && !selectedPanel && groupCount > 1 && <GroupPanel />}
          {panel === 'cabinet' && !selectedPanel && groupCount <= 1 && (selected ? (
            <>
              <Inspector key={selected.id} cab={selected} issues={issues.filter((i) => i.cabinetId === selected.id).map((i) => i.message)} tab={sidebarAll ? 'all' : undefined} />
              <label className="check-inline hint"><input type="checkbox" checked={sidebarAll} onChange={(e) => setSidebarAll(e.target.checked)} /> Show every setting in this sidebar</label>
            </>
          ) : (
            <div className="empty">
              <p><strong>Click a cabinet</strong> to edit its size, openings and placement.</p>
              <p>Add cabinets from the list on the left. Set how you build them under <em>Shop standards</em>.</p>
              <p className="muted">{project.cabinets.length} cabinets in {project.rooms?.length ? `the ${project.roomName ?? "room"}` : "this job"}.</p>
              {project.cabinets.length > 1 && <p><button className="mini" onClick={() => useStore.getState().selectCeiling()}>Pick everything that reaches the ceiling (to crown it)</button></p>}
              {project.cabinets.some((c) => c.kind === 'wall' && c.rows.some((r) => r.type === 'doors')) && (
                <p><button className="mini" title="One lift-up door per opening on every upper, on Blum Aventos HK top lift systems (undo puts them back)" onClick={() => useStore.getState().commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (c.kind === 'wall' ? { ...c, rows: c.rows.map((r) => (r.type === 'doors' ? { ...r, doors: 1 as const, lift: true } : r)) } : c)) }))}>Lift-up doors on every upper</button></p>
              )}
            </div>
          ))}
          {panel === 'cutlist' && (
            <div>
              <p className="hint">Everything cut in the shop, grouped by material. Sheet counts are a rough estimate until the sheet optimizer is built.</p>
              <PartsTable cabinets={project.cabinets} />
            </div>
          )}
          {panel === 'order' && (
            <div>
              <p className="hint">Doors, drawer fronts and dovetail drawer boxes for the whole job, sized from the face frame openings. Sizes are finished width × height.</p>
              <p><button onClick={() => setDialog('drawer')}>Drawer box calculator…</button></p>
              <ReleasePanel />
              {(project.rooms?.length ?? 0) > 0 && <p className="hint">Every room of the job ({roomProjects(project).map((r) => r.roomName).join(', ')}): the same size from two rooms is one line.</p>}
              <OrderList cabinets={roomProjects(project).flatMap((r) => r.cabinets)} />
              <EagleRequests />
              <HardwareOrder />
              <LightingOrder />
              <BeadboardOrder />
              <MoldingOrder />
              <DoorOrderList />
            </div>
          )}
        </div>
      </aside>
      </>
      )}

      <Editor issuesFor={(id) => issues.filter((i) => i.cabinetId === id).map((i) => i.message)} />
      {dialog === 'file' && <ProjectDialog onClose={() => setDialog(null)} />}
      <CommandSearch open={cmdOpen} onClose={closeCmd} openFile={openFileCmd} />
      {dialog === 'drawer' && <DrawerCalculator onClose={() => setDialog(null)} />}
      {dialog === 'new' && (
        <div className="modal-back" onClick={() => setDialog(null)}>
          <div className="modal small" role="dialog" aria-modal="true" aria-labelledby="new-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="new-title">Start a new job?</h2>
            <p>This clears the current layout. Undo can bring it back, or save it first under <em>Project file</em>.</p>
            <div className="modal-actions">
              <button onClick={() => setDialog(null)}>Cancel</button>
              <button onClick={() => { useStore.getState().loadProject({ ...sampleProject(), name: 'New job', cabinets: [] }); setDialog(null); }}>Blank room</button>
              <button className="primary" onClick={() => { useStore.getState().loadProject(sampleProject()); setDialog(null); }}>Sample kitchen</button>
            </div>
          </div>
        </div>
      )}
      <ConfirmHost />
    </div>
  );
}

function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
      const st = useStore.getState();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); return; }
      const id = st.selectedId;
      if (!id || st.mode !== 'design' || st.editing) return;
      const many = picked(st);
      if (many.length > 1) {
        // A picked group moves together; Escape lets go of it
        if (e.key === 'Escape') st.select(null);
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); st.moveGroup((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 16)); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); st.moveGroup(0, (e.key === 'ArrowDown' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 16)); }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); st.removeCabinet(id); }
      else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); st.duplicateCabinet(id); }
      else if (e.key === 'Escape') st.select(null);
      else if (e.key.startsWith('Arrow')) {
        const step = e.shiftKey ? 1 : 1 / 16;
        const c = st.project.cabinets.find((x) => x.id === id);
        if (!c) return;
        const sign = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
        if (freeStanding(c)) {
          // Standing off its wall: arrows move it the way they point on screen. In the plan (back
          // wall at the top) left/right is across the room and up/down toward or away from the back
          // wall; in an elevation, left/right runs along that wall
          e.preventDefault();
          const elev = st.view.startsWith('elev-') ? (st.view.slice(5) as WallId) : null;
          if (elev) { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return; const [ax, az] = wallAxes[elev].along; st.updateCabinet(id, shiftInRoom(c, sign * step * ax, sign * step * az)); }
          else st.updateCabinet(id, e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? shiftInRoom(c, sign * step, 0) : shiftInRoom(c, 0, sign * step));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          st.updateCabinet(id, { offset: c.offset + sign * step });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
