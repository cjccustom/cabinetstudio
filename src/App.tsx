import { FurnitureBuilder } from './ui/FurnitureBuilder';
import { roomProjects } from './model/rooms';
import { RoomTabs } from './ui/RoomTabs';
import { DrawingsMain, DrawingsPanel, DrawingsSide } from './ui/Drawings';
import { ConfirmHost } from './ui/Confirm';
import { ClientMain, ClientPanel, ClientsSide } from './ui/Clients';
import { RenderInputs, RenderSide, RenderStage } from './ui/Rendering';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { startShop } from './shop/shop';
import { freeStanding, picked, useStore } from './store';
import { shiftInRoom, wallAxes } from './model/layout';
import type { WallId } from './model/types';
import { GroupPanel } from './ui/GroupPanel';
import { Scene } from './three/Scene';
import { Design2D, Viewport3D } from './ui/Viewport';
import { useGraphics } from './graphics';
import { Sidebar } from './ui/Sidebar';
import { Inspector } from './ui/Inspector';
import { Editor } from './ui/Editor';
import { DesignToolbar, ViewCorner } from './ui/DesignToolbar';
import { StatusBar } from './ui/StatusBar';
import { OrderList, PartsTable } from './ui/PartsTable';
import { ReleasePanel } from './ui/Release';
import { SaveStatus } from './ui/SaveStatus';
import { AltTabs } from './ui/AltTabs';
import { CommandSearch } from './ui/Commands';
import { action, actionForKey, tooltip, type ActionContext } from './ui/actions';
import { FileMenu, Rail, SearchButton, SettingsPage, StageTabs } from './ui/Shell';
import { workspaceOf } from './ui/shell';
import { fitPanels, panelLayout, usePrefs } from './ui/workspacePrefs';
import { Divider } from './ui/Panel';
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
import { findIssues, type Issue } from './model/layout';
import { sampleProject } from './model/defaults';
import { Present } from './ui/Present';
import { Meeting } from './ui/Meeting';


export default function App() {
  const has3d = useGraphics().mode === '3d';
  // The shop's shared data (machine, work-at-height prices, saved cabinets...) from the start, whatever tab opens first
  useEffect(() => { void startShop(); startAutoTrack(); }, []);
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedId);
  const view = useStore((s) => s.view);
  const mode = useStore((s) => s.mode);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const [panel, setPanel] = useState<'cabinet' | 'cutlist' | 'order'>('cabinet');
  // The sidebar shows the everyday settings; everything else is a double-click away, unless asked for here
  const sidebarAll = usePrefs((p) => p.sidebarAll);
  const setSidebarAll = (v: boolean) => usePrefs.getState().setPrefs({ sidebarAll: v });
  const [dialog, setDialog] = useState<null | 'file' | 'new' | 'drawer'>(null);
  // Command search: ⌘K or Ctrl+K anywhere
  const [cmdOpen, setCmdOpen] = useState(false);
  const closeCmd = useCallback(() => setCmdOpen(false), []);
  // What actions need from the shell: its dialogs and command search
  const ctx = useMemo((): ActionContext => ({ openDialog: (k) => setDialog(k), toggleSearch: () => setCmdOpen((o) => !o) }), []);

  const issues = useMemo((): Issue[] => [
    // Sizes that can't be built come first: they hold back the orders and the CNC files
    ...project.cabinets.flatMap((c) => cabinetChecksCached(project, c)).map((x) => ({ cabinetId: x.cabinetId!, message: x.level === 'block' ? `Can’t be ordered: ${x.message}` : x.message })),
    ...findIssues(project.room, project.cabinets, project.settings), ...openingIssues(project), ...ladderIssues(project), ...doorSwingIssues(project)], [project]);
  const issueIds = useMemo(() => new Set(issues.map((i) => i.cabinetId)), [issues]);
  const selectedPanel = (project.panels ?? []).find((w) => w.id === selectedId) ?? null;
  const selected = project.cabinets.find((c) => c.id === selectedId) ?? null;
  const groupCount = picked({ selectedId, group: useStore((s) => s.group) }).length;

  useEffect(() => { if (selectedId) setPanel('cabinet'); }, [selectedId]);
  useKeyboard(ctx);
  // The stage last shown in each workspace: the rail goes back to it
  useEffect(() => {
    const ws = workspaceOf(mode).id;
    const last = usePrefs.getState().lastStage;
    if (last[ws] !== mode) usePrefs.getState().setPrefs({ lastStage: { ...last, [ws]: mode } });
  }, [mode]);
  // Design's panels (W3): open, closed or resized here, else following the window; focus mode hides both
  const winW = useWindowWidth();
  const prefs = usePrefs((p) => ({ leftWidth: p.leftWidth, rightWidth: p.rightWidth, leftOpen: p.leftOpen, rightOpen: p.rightOpen, focus: p.focus }), shallowEq);
  const lay = mode === 'design' ? fitPanels(panelLayout(prefs, winW), winW) : null;
  const present = useStore((s) => s.present);
  const meeting = useStore((s) => s.meeting);
  if (meeting) return <Meeting />;
  if (present) return <Present />;

  return (
    <div className={`app mode-${mode}${lay && !lay.leftOpen ? ' left-closed' : ''}${lay && !lay.rightOpen ? ' right-closed' : ''}${lay && prefs.focus ? ' focus' : ''}`}
      style={lay ? ({ '--left': `${lay.leftOpen ? lay.left : 0}px`, '--right': `${lay.rightOpen ? lay.right : 0}px` } as React.CSSProperties) : undefined}>
      <Rail />
      <header className="topbar">
        <div className="crumbs">
          <span className="job" title={`This job · Cabinet Studio build ${__BUILD__}`}>{project.name}</span>
          <RoomTabs />
          <AltTabs />
        </div>
        <StageTabs />
        <span className="spacer" />
        <div className="actions">
          <SaveStatus />
          <button onClick={() => action('act:undo').run(ctx)} disabled={!canUndo} title={tooltip(action('act:undo'))}>Undo</button>
          <button onClick={() => action('act:redo').run(ctx)} disabled={!canRedo} title={tooltip(action('act:redo'))}>Redo</button>
          <SearchButton ctx={ctx} />
          <FileMenu ctx={ctx} />
        </div>
      </header>
      {mode === 'design' && <DesignToolbar has3d={has3d} />}
      {mode === 'design' && <StatusBar issues={issues} has3d={has3d} />}

      {mode === 'settings' ? (
        <SettingsPage />
      ) : mode === 'parts' ? (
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
      {lay?.leftOpen && <Divider side="left" width={lay.left} />}
      {lay?.rightOpen && <Divider side="right" width={lay.right} />}

      <main className="stage">
        <Viewport3D what="Showing the design" fallback={<Design2D view={view} />}><Scene issueIds={issueIds} /></Viewport3D>
        {has3d && <ViewCorner />}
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
      <CommandSearch open={cmdOpen} onClose={closeCmd} ctx={ctx} />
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

function useKeyboard(ctx: ActionContext) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      // An open dialog owns the keyboard: no app shortcuts reach the design behind it. Escape
      // closes the top dialog the way a click outside it does (a busy dialog ignores both).
      const modal = Array.from(document.querySelectorAll('[aria-modal="true"]')).pop();
      if (modal) {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          const back = modal.closest('.modal-back');
          if (back instanceof HTMLElement) { e.preventDefault(); back.click(); }
        }
        // ⌘K still toggles its own search box shut
        if (modal.classList.contains('cmd') && actionForKey(e, true)?.id === 'act:search') { e.preventDefault(); ctx.toggleSearch(); }
        return;
      }
      // A control that handled the key itself (a divider's arrows) keeps it
      if (e.defaultPrevented) return;
      // An open menu or popover keeps its keys (arrows, Enter; Escape closes it): no shortcut runs underneath
      if (document.querySelector('.menu-pop, .pop-panel:not([hidden])')) return;
      const inField = !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      // Listed keys (undo, redo, ⌘K, duplicate, delete, Escape) come from the action list
      const a = actionForKey(e, inField);
      if (a) { if (!a.keepDefault) e.preventDefault(); a.run(ctx); return; }
      if (inField) return;
      const st = useStore.getState();
      const id = st.selectedId;
      if (!id || st.mode !== 'design' || st.editing) return;
      const many = picked(st);
      if (many.length > 1) {
        // A picked group moves together (Escape lets go of it: an action)
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); st.moveGroup((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 16)); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); st.moveGroup(0, (e.key === 'ArrowDown' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 16)); }
        return;
      }
      if (e.key.startsWith('Arrow')) {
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
  }, [ctx]);
}

/** The window's width, kept current: the panels follow it until the person sets them. */
function useWindowWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1440 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

function shallowEq<T extends Record<string, unknown>>(a: T, b: T): boolean {
  return Object.keys(a).every((k) => a[k] === b[k]);
}
