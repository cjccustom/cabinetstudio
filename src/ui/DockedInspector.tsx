// The one inspector (CS-654 W4, decision D2): docked on the right, it shows whatever is in hand, in collapsible
// sections, and replaces the floating Editor window that double-click used to open over the design.
//
//   a cabinet       its name, a ‹ › step through the job, Issues, then one section per former Editor tab
//                   (Size & placement, Openings or the kind's own, How it's built, Top/base & mouldings,
//                   Proposal/notes & drawings, Cut parts), then its actions
//   a panel         the beadboard panel's settings, each section folding
//   several picked  the group panel (arrange, sizes, match properties, finish), each section folding
//   a room element  the ceiling, lighting, ladder, sections & details, or a door or window
//   nothing         the room: what's in it, the job-wide actions, and its elements to open
//
// Every section renders the same components the Editor did, so each field is the same field (the parity is
// checked in the browser by `check:inspector` against the Editor's record). Open sections are kept per device.
import { patchOpening } from '../model/openingProvenance';
import { picked, useStore, type Editing } from '../store';
import { CabinetActions, Inspector, inspectorTabs, kindLabel } from './Inspector';
import { PanelInspector } from './PanelInspector';
import { GroupPanel } from './GroupPanel';
import { RoomPanel } from './Sidebar';
import { CofferSection, FasciaSection } from './CofferSection';
import { LightingSection, OpeningEditor } from './RoomDetails';
import { LadderSection } from './LadderSection';
import { DetailButtons, DetailsSection } from './DetailsSection';
import { ISection, SectionHost, setSections } from './InspectorSection';
import { SiteReference } from './SiteReference';
import type { Cabinet } from '../model/types';

export function DockedInspector({ issuesFor }: { issuesFor: (id: string) => string[] }) {
  const selectedId = useStore((s) => s.selectedId);
  const group = useStore((s) => s.group);
  const editing = useStore((s) => s.editing);
  const cabinets = useStore((s) => s.project.cabinets);
  const panels = useStore((s) => s.project.panels);
  const panel = (panels ?? []).find((w) => w.id === selectedId);
  if (panel) return <SectionHost.Provider value={{ prefix: 'panel' }}><PanelInspector key={panel.id} panel={panel} /></SectionHost.Provider>;
  if (picked({ selectedId, group }).length > 1) return <SectionHost.Provider value={{ prefix: 'group' }}><GroupPanel /></SectionHost.Provider>;
  const cab = cabinets.find((c) => c.id === selectedId);
  if (cab) return <CabinetInspector key={cab.id} cab={cab} issues={issuesFor(cab.id)} />;
  if (editing && editing.kind !== 'cabinet' && editing.kind !== 'panel') return <RoomElement editing={editing as RoomEditing} />;
  return <RoomInspector />;
}

function CabinetInspector({ cab, issues }: { cab: Cabinet; issues: string[] }) {
  const cabinets = useStore((s) => s.project.cabinets);
  const update = useStore((s) => s.updateCabinet);
  const tabs = inspectorTabs(cab);
  const ids = [...(issues.length ? ['insp:issues'] : []), ...tabs.map((t) => `insp:${t.id}`)];
  const i = cabinets.indexOf(cab);
  const step = (d: number) => { const n = cabinets[(i + d + cabinets.length) % cabinets.length]; if (n) useStore.getState().select(n.id); };
  return (
    <div className="inspector docked">
      <div className="insp-head">
        <input id="cab-name" className="name-input" aria-label="Cabinet name" value={cab.name} onChange={(e) => update(cab.id, { name: e.target.value })} />
        <span className="kind">{kindLabel[cab.kind]}</span>
      </div>
      <div className="insp-tools">
        {cabinets.length > 1 && (
          <span className="editor-step">
            <button className="mini" title="Previous cabinet" aria-label="Previous cabinet" onClick={() => step(-1)}>‹</button>
            <span className="muted">{i + 1} of {cabinets.length}</span>
            <button className="mini" title="Next cabinet" aria-label="Next cabinet" onClick={() => step(1)}>›</button>
          </span>
        )}
        <span className="spacer" />
        <button className="link-btn" onClick={() => setSections(ids, true)}>Open all</button>
        <button className="link-btn" onClick={() => setSections(ids, false)}>Close all</button>
      </div>
      {issues.length > 0 && (
        <ISection id="insp:issues" title="Issues" count={issues.length} defaultOpen>
          <ul className="issues">{issues.map((m) => <li key={m}>{m}</li>)}</ul>
        </ISection>
      )}
      {tabs.map((t) => (
        <ISection key={t.id} id={`insp:${t.id}`} title={t.label} defaultOpen={t.id === 'size' || t.id === 'fronts'}>
          <Inspector cab={cab} issues={[]} tab={t.id} bare />
          {t.id === 'proposal' && <DetailButtons cab={cab} />}
        </ISection>
      ))}
      <CabinetActions cab={cab} />
    </div>
  );
}

type RoomEditing = Exclude<Editing, { kind: 'cabinet' | 'panel'; id: string; tab?: string }>;
const elementTitle: Record<string, string> = { ceiling: 'Ceiling & coffers', lights: 'Lighting', ladder: 'Rolling ladder', details: 'Sections & details' };

/** A room element in hand: the ceiling, the lighting, the ladder, sections and details, or one door or window. */
function RoomElement({ editing }: { editing: RoomEditing }) {
  const openings = useStore((s) => s.project.openings);
  const species = useStore((s) => s.project.settings.moldSpecies);
  const commit = useStore((s) => s.commit);
  const back = () => useStore.getState().select(null);
  const opening = editing.kind === 'opening' ? (openings ?? []).find((o) => o.id === editing.id) : undefined;
  if (editing.kind === 'opening' && !opening) return <RoomInspector />;
  return (
    <div className="inspector docked">
      <div className="insp-head">
        <strong className="name-text">{opening ? opening.name : elementTitle[editing.kind]}</strong>
        <span className="kind">{opening ? 'Door or window' : 'Room'}</span>
      </div>
      <div className="insp-tools"><button className="link-btn" onClick={back} title="Back to the room (Esc)">‹ Room</button></div>
      {editing.kind === 'ceiling' && <>
        <ISection id="room:ceiling" title="Ceiling" defaultOpen><FasciaSection /><CofferSection /><DetailButtons ceiling /></ISection>
        <ISection id="room:lights" title="Lighting" defaultOpen><LightingSection /></ISection>
      </>}
      {editing.kind === 'lights' && <ISection id="room:lights" title="Lighting" defaultOpen><LightingSection /></ISection>}
      {editing.kind === 'ladder' && <ISection id="room:ladder" title="Rolling ladder" defaultOpen><LadderSection /></ISection>}
      {editing.kind === 'details' && <ISection id="room:details" title="Sections & details" defaultOpen><DetailsSection /></ISection>}
      {opening && (
        <ISection id="room:opening" title="Door or window" defaultOpen>
          <OpeningEditor key={opening.id} o={opening} species={species} open
            put={(patch) => commit((p) => ({ ...p, openings: (p.openings ?? []).map((o) => (o.id === opening.id ? patchOpening(o, patch) : o)) }))}
            remove={() => { commit((p) => ({ ...p, openings: (p.openings ?? []).filter((x) => x.id !== opening.id) })); back(); }} />
        </ISection>
      )}
    </div>
  );
}

/** Nothing picked: the room, the job-wide actions, and the room's elements to open here. */
function RoomInspector() {
  const project = useStore((s) => s.project);
  const edit = useStore((s) => s.edit);
  const openings = project.openings ?? [];
  return (
    <div className="inspector docked room">
      <div className="insp-head">
        <strong className="name-text">{project.rooms?.length ? project.roomName ?? 'Room' : 'Room'}</strong>
        <span className="kind">{project.cabinets.length} cabinets</span>
      </div>
      <div className="empty">
        <p><strong>Click a cabinet</strong> to edit its size, openings and placement; double-click to open a section.</p>
        <p>Add cabinets from the <em>Library</em> on the left or with Add (A); the <em>Outline</em> lists everything in the job. The room's size, finishes, walls, floor and trim are below.</p>
      </div>
      <ISection id="room:job" title="Whole job" defaultOpen>
        <div className="isec-list">
          {project.cabinets.length > 1 && <button className="mini" onClick={() => useStore.getState().selectCeiling()}>Pick everything that reaches the ceiling (to crown it)</button>}
          {project.cabinets.some((c) => c.kind === 'wall' && c.rows.some((r) => r.type === 'doors')) && (
            <button className="mini" title="One lift-up door per opening on every upper, on Blum Aventos HK top lift systems (undo puts them back)" onClick={() => useStore.getState().commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (c.kind === 'wall' ? { ...c, rows: c.rows.map((r) => (r.type === 'doors' ? { ...r, doors: 1 as const, lift: true } : r)) } : c)) }))}>Lift-up doors on every upper</button>
          )}
          <button className="mini" title="Release, doors and drawer fronts, drawer boxes, hardware, lighting, beadboard and mouldings (Shop › Orders)" onClick={() => useStore.getState().setMode('orders')}>Orders for this job…</button>
          <button className="mini" title="Sheet layouts, labels and every part from the design (Shop › Cut lists)" onClick={() => useStore.getState().setMode('cutlist')}>Cut list for this job…</button>
        </div>
      </ISection>
      <ISection id="room:elements" title="In this room" defaultOpen count={4 + openings.length}>
        <div className="isec-list">
          <button className="mini" onClick={() => edit({ kind: 'ceiling' })}>Ceiling & coffers</button>
          <button className="mini" onClick={() => edit({ kind: 'lights' })}>Lighting</button>
          <button className="mini" onClick={() => edit({ kind: 'ladder' })}>Rolling ladder</button>
          <button className="mini" onClick={() => edit({ kind: 'details' })}>Sections & details</button>
          {openings.map((o) => <button key={o.id} className="mini" onClick={() => edit({ kind: 'opening', id: o.id })}>{o.name}</button>)}
        </div>
      </ISection>
      {/* W9: the room's reference scan and site measurements (exchange feature only) */}
      <SiteReference />
      {/* The room's own settings (the left panel's Room page until W5), shut until opened */}
      <SectionHost.Provider value={{ prefix: 'rset', shut: true }}><RoomPanel /></SectionHost.Provider>
    </div>
  );
}
