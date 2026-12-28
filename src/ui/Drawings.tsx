import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { applyTemplate, newTemplate, optionalSheetLabel, withDefaultTemplate, type OptionalSheet } from '../drawings/templates';
import { saveTemplate, startShop, useShop } from '../shop/shop';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { useStore } from '../store';
import { customerSet, drawingsOf, installSet, jobCustomerSet, papers, setDocument, sheetCss, shopSet, type DrawingSettings, type Paper, type Sheet, type SheetText } from '../drawings/sheets';
import { drawingQA, orphanEdits, type QaFinding } from '../drawings/qa';
import { measureSheet } from '../drawings/qaLayout';
import type { Project } from '../model/types';
import { drawnDimIds, scaleName, scales, type AddedDim, type DimEdit } from '../drawings/draw';
import { renderOf } from '../model/rendering';
import { clientName, clientOf, COMPANY } from '../model/client';
import { blobToDataUrl, capability, shrinkImage, type Downloads } from '../runtime';
import { asciiHtml, writeFile } from '../dropbox';
import { Field, Section } from './fields';
import { DetailsSection } from './DetailsSection';
import { cofferOf } from '../model/coffer';
import { wallNames, wallOrder } from '../model/layout';
import { cutListDocument, shopPacketDocument } from '../drawings/packet';
import { markIssued, withPictures } from './setPictures';
import { designFingerprint, issueJobRevision, jobRevisionPlan, revChanges, revDate, revSnapshot } from '../model/revisions';
import { altRef } from '../model/alternatives';
import { logActivity } from '../model/dashboard';
import { jobRooms } from '../model/rooms';
import { furnitureOf } from '../model/furniture';
import { engineeringHtml } from '../drawings/furnitureEng';
import { labelFormats, type LabelFormat } from '../drawings/labels';

type SetKind = 'customer' | 'shop' | 'install';
const useSetKind = create<{ kind: SetKind; set: (k: SetKind) => void }>((set) => ({ kind: 'customer', set: (kind) => set({ kind }) }));

function useDrawings() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  // Kept the same object until the drawings change, so the sheets aren't redrawn on every render
  const d = useMemo(() => drawingsOf(project), [project]);
  const put = (patch: Partial<DrawingSettings>) => commit((p) => ({ ...p, drawings: { ...drawingsOf(p), ...patch } }));
  return { project, d, put };
}

const buildSet = (kind: SetKind, p: Project, d: DrawingSettings) => (kind === 'customer' ? customerSet(p, d) : kind === 'install' ? installSet(p, d) : shopSet(p, d));

/** The set on screen, and the dimension ids drawn while building it (for orphaned dimension edits). */
/**
 * The sheets for one design and set, built once and shared by the panels that show them (the sheets,
 * the list, the checks). Keyed on the project object itself: any change makes a new one, so a set is
 * never shown for a design it wasn't drawn from.
 */
let lastSet: { kind: SetKind; project: Project; value: { sheets: Sheet[]; drawn: Set<string> } } | null = null;
function useSheetsAndDims(): { sheets: Sheet[]; drawn: Set<string> } {
  const { project, d } = useDrawings();
  const kind = useSetKind((s) => s.kind);
  return useMemo(() => {
    if (lastSet && lastSet.kind === kind && lastSet.project === project) return lastSet.value;
    const sheets = buildSet(kind, project, d);
    const value = { sheets, drawn: new Set(drawnDimIds()) };
    lastSet = { kind, project, value };
    return value;
  }, [project, d, kind]);
}
function useSheets(): Sheet[] { return useSheetsAndDims().sheets; }

/** Findings measured on the rendered sheets (qaLayout), for the set and design on screen. */
const useMeasured = create<{ key: unknown; findings: QaFinding[]; set: (key: unknown, findings: QaFinding[]) => void }>((set) => ({ key: null, findings: [], set: (key, findings) => set({ key, findings }) }));

/** One sheet's drawing, set into the page only when it changes (so what's under the pointer stays put). */
const SheetSvg = memo(function SheetSvg({ svg, zoom, w, h }: { svg: string; zoom: number; w: number; h: number }) {
  return <div style={{ transform: `scale(${zoom})`, transformOrigin: '0 0', width: `${w}in`, height: `${h}in` }} dangerouslySetInnerHTML={{ __html: svg }} />;
});

const setTitle = (kind: SetKind, name: string) => `${name} - ${kind === 'customer' ? 'Drawings' : kind === 'install' ? 'Installation drawings' : 'Shop drawings'}`;

/** The set as a file: the cover picture is put inside it, so the file stands on its own. */
async function exportDocument(kind: SetKind): Promise<{ name: string; html: string }> {
  const p = kind === 'customer' ? await withPictures(useStore.getState().project) : useStore.getState().project;
  let d = drawingsOf(p);
  if (d.cover && !d.cover.startsWith('data:')) {
    try { d = { ...d, cover: await blobToDataUrl(await shrinkImage(await (await fetch(d.cover)).blob(), 2000, 0.85)) }; } catch { d = { ...d, cover: undefined }; }
  }
  const sheets = buildSet(kind, p, d);
  const who = clientName(clientOf(p)) || p.name;
  const name = `${setTitle(kind, who)}${d.rev ? ` - Rev ${d.rev}` : ''}.html`.replace(/[\\/:*?"<>|]/g, '');
  return { name, html: asciiHtml(setDocument(name.replace(/\.html$/, ''), sheets, d.paper)) };
}

/** The shop packet as a file: drawings, face frame assembly, job materials. Or the cut lists (letter): cut diagrams, face frame list, labels. */
function exportPacket(labels: LabelFormat, what: 'packet' | 'cuts' = 'packet'): { name: string; html: string } {
  const p = useStore.getState().project;
  const d = drawingsOf(p);
  const who = clientName(clientOf(p)) || p.name;
  const name = `${who} - ${what === 'cuts' ? 'Cut lists' : 'Shop packet'}${d.rev ? ` - Rev ${d.rev}` : ''}.html`.replace(/[\\/:*?"<>|]/g, '');
  const title = name.replace(/\.html$/, '');
  return { name, html: asciiHtml(what === 'cuts' ? cutListDocument(p, { labels, title }) : shopPacketDocument(p, { title })) };
}

/* ---------- Left: which set, paper, cover, and getting it out ---------- */

export function DrawingsSide() {
  const { project, d, put } = useDrawings();
  const { kind, set } = useSetKind();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const r = renderOf(project);
  const quoteRendering = r.images.find((i) => i.id === r.quoteId) ?? r.images.filter((i) => i.kind === 'rendering').slice(-1)[0];

  const [labelFmt, setLabelFmt] = useState<LabelFormat>('8163');
  // A new revision: what changed since the set last went out, listed for editing
  const [revNote, setRevNote] = useState<string | null>(null);
  const [revTags, setRevTags] = useState<string[]>([]);
  const startRev = () => { const ch = revChanges(d.revBase, project); setRevTags(ch.tags); setRevNote(ch.lines.join('\n')); };
  const saveRev = () => {
    const rev = d.rev + 1;
    put({ rev, revisions: [...(d.revisions ?? []), { rev, date: revDate(), note: (revNote ?? '').trim(), tags: revTags }], revBase: revSnapshot(project) });
    setRevNote(null);
  };
  const download = async (packet: false | 'packet' | 'cuts' = false) => {
    setBusy(true); setMsg('');
    try {
      const downloads = await capability<Downloads>('downloads');
      const { name, html } = packet ? exportPacket(labelFmt, packet) : await exportDocument(kind);
      markIssued();
      if (downloads) await downloads.save({ filename: name, data: new Blob([html], { type: 'text/html' }) });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        a.download = name;
        a.click();
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'declined' && code !== 'cancelled') setMsg('Couldn’t save the file.');
    } finally { setBusy(false); }
  };
  const toDropbox = async (packet: false | 'packet' | 'cuts' = false) => {
    if (!project.dropbox) return;
    setBusy(true); setMsg('');
    try {
      const { name, html } = packet ? exportPacket(labelFmt, packet) : await exportDocument(kind);
      await writeFile(project.dropbox.path, name, html);
      // The shop needs each table's or bench's joinery with its drawings: its engineering set goes beside them
      const eng: string[] = [];
      if (packet === 'packet' || (!packet && kind === 'shop')) for (const t of furnitureOf(project)) {
        const n = `${t.name} - engineering set.html`;
        await writeFile(project.dropbox.path, n, engineeringHtml(t, { company: project.drawings?.titleCompany ?? COMPANY, job: project.name, client: clientName(clientOf(project)) || undefined, disclaimer: project.drawings?.disclaimer }));
        eng.push(n);
      }
      markIssued();
      setMsg(`Saved to ${project.dropbox.path}/${name}${eng.length ? `, with ${eng.join(', ')} (joinery, Domino settings, each part drawn)` : ''}`);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <aside className="sidebar">
      <div className="side-body">
        <TemplatePanel />
        <Section title="Drawing set">
          <div className="seg" role="radiogroup" aria-label="Set">
            <button role="radio" aria-checked={kind === 'customer'} className={kind === 'customer' ? 'on' : ''} onClick={() => set('customer')}>For the customer</button>
            <button role="radio" aria-checked={kind === 'shop'} className={kind === 'shop' ? 'on' : ''} onClick={() => set('shop')}>Shop drawings</button>
            <button role="radio" aria-checked={kind === 'install'} className={kind === 'install' ? 'on' : ''} onClick={() => set('install')}>Installation</button>
          </div>
          <p className="hint">{kind === 'install' ? 'For the install crew: the floor plan, then each wall with placements from the corner, heights, fillers, scribes, blocking, pulls, power and what gets cut on site. No box parts.' : kind === 'customer' ? 'Cover, floor plan and a dimensioned elevation of each wall with cabinets.' : 'An assembly sheet for each wall, then a sheet for every cabinet: face frame, section and parts.'}</p>
          <div className="grid2">
            <Field label="Paper" htmlFor="dw-paper">
              <select id="dw-paper" value={d.paper} onChange={(e) => put({ paper: e.target.value as Paper })}>
                {(Object.keys(papers) as Paper[]).map((k) => <option key={k} value={k}>{papers[k].label}</option>)}
              </select>
            </Field>
            <Field label="Revision" htmlFor="dw-rev">
              <div className="order-actions" style={{ margin: 0 }}>
                <span id="dw-rev">{d.rev ? `Rev ${d.rev}` : 'Original'}</span>
                {revNote == null && jobRooms(project).length < 2 && <button className="mini" onClick={startRev}>New revision</button>}
              </div>
            </Field>
          </div>
          {revNote != null && (
            <div className="rev-form">
              <Field label={`Rev ${d.rev + 1}: what changed (a line each; prints on the cover)`} htmlFor="dw-revnote">
                <textarea id="dw-revnote" rows={4} value={revNote} onChange={(e) => setRevNote(e.target.value)} />
              </Field>
              {revTags.length > 0 && <p className="hint">Marked with a triangle on the drawings: {revTags.join(', ')}.</p>}
              {!d.revBase && <p className="hint">No copy of the design was kept when the last set went out, so type the changes. From now on they’re listed for you.</p>}
              <div className="order-actions">
                <button className="mini primary" disabled={!revNote.trim()} onClick={saveRev}>Start Rev {d.rev + 1}</button>
                <button className="mini" onClick={() => setRevNote(null)}>Cancel</button>
              </div>
            </div>
          )}
          {(d.revisions ?? []).length > 0 && revNote == null && (
            <ul className="rev-list">{[...(d.revisions ?? [])].reverse().map((r) => <li key={r.rev}><b>Rev {r.rev}</b> {r.date}: {r.note.split('\n').join('; ')}</li>)}</ul>
          )}
        </Section>

        {jobRooms(project).length > 1 && <JobRevision />}

        <DetailsSection />

        {kind === 'customer' && (
          <Section title="Cover picture">
            {d.cover ? <img className="quote-render" src={d.cover} alt="Cover" /> : <p className="hint">None yet.</p>}
            <div className="order-actions">
              {quoteRendering && <button className="mini" onClick={() => put({ cover: quoteRendering.url })}>Use the rendering</button>}
              {d.cover && <button className="mini" onClick={() => put({ cover: undefined })}>Remove</button>}
            </div>
            <p className="hint">Or use a 3D view: in Design, turn the view the way you want it and press <b>Use as cover</b>.</p>
          </Section>
        )}

        {kind === 'customer' && (
          <Section title={`3D views sheet${(d.shots ?? []).length ? ` (${(d.shots ?? []).length})` : ''}`}>
            {!(d.shots ?? []).length && <p className="hint">None yet. In Design, turn the 3D view to show a wall or corner the way the customer should see it and press <b>Add to drawings</b>. Do it for each view you want; saved renderings go on the sheet too.</p>}
            <ul className="shots">
              {(d.shots ?? []).map((x, i) => (
                <li key={i}>
                  <img src={x.url} alt={x.label} />
                  <input aria-label={`Caption for view ${i + 1}`} value={x.label} onChange={(e) => put({ shots: (d.shots ?? []).map((y, k) => (k === i ? { ...y, label: e.target.value } : y)) })} />
                  <button className="mini" disabled={i === 0} aria-label={`Move view ${i + 1} earlier`} onClick={() => { const a = [...(d.shots ?? [])]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; put({ shots: a }); }}>↑</button>
                  <button className="mini danger" aria-label={`Remove view ${i + 1}`} onClick={() => put({ shots: (d.shots ?? []).filter((_, k) => k !== i) })}>×</button>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {kind === 'customer' && (
          <Section title="Notes on the cover">
            <textarea id="dw-notes" aria-label="Notes on the cover" rows={4} value={d.notes} placeholder="Paint color, hardware, anything to point out" onChange={(e) => put({ notes: e.target.value })} />
          </Section>
        )}

        {kind === 'customer' && (
          <Section title="Side walls on the elevations">
            {wallOrder.map((w) => (
              <Field key={w} label={wallNames[w]} htmlFor={`dw-sides-${w}`}>
                <select id={`dw-sides-${w}`} value={d.sides?.[w] ?? ''} onChange={(e) => put({ sides: { ...d.sides, [w]: (e.target.value || undefined) as 'section' | 'side' | undefined } })}>
                  <option value="">Just this wall</option>
                  <option value="section">With the side walls and ceiling in section (shaded)</option>
                  <option value="side">With the side walls as seen from here</option>
                </select>
              </Field>
            ))}
            <p className="hint">In section, what's built on the side walls and the coffered ceiling is cut and shaded solid, so the customer sees how far everything comes out into the room without its insides. Seen from here shows the side of anything exposed: end panels, crown and base returns.</p>
          </Section>
        )}

        {cofferOf(project).on && (
          <Section title="Ceiling plan">
            <label className="check-inline"><input type="checkbox" checked={d.rcpLights ?? true} onChange={(e) => put({ rcpLights: e.target.checked })} /> Show the recessed lights</label>
            <label className="check-inline"><input type="checkbox" checked={!!d.rcpCenters} onChange={(e) => put({ rcpCenters: e.target.checked || undefined })} /> Dimension the beam centerlines</label>
          </Section>
        )}

        <Section title="Shop drawings">
          <Field label="Cabinets built the same way" htmlFor="dw-shop-layout">
            <select id="dw-shop-layout" value={d.shopLayout ?? 'family'} onChange={(e) => put({ shopLayout: e.target.value === 'cabinet' ? 'cabinet' : undefined })}>
              <option value="family">By family: a full set for the typical cabinet, one sheet for each other size</option>
              <option value="cabinet">Detailed: a full set for every group of identical cabinets</option>
            </select>
          </Field>
          <p className="hint">Cabinets in a family are built the same way: the same parts, joinery and hardware. Only their sizes or hand differ. Each other size gets its own drawings and the parts that differ, with the differences in bold.</p>
        </Section>

        <Section title="Get the drawings">
          <div className="order-actions">
            <button className="primary" disabled={busy} onClick={() => download()}>Download</button>
            <button disabled={busy || !project.dropbox} onClick={() => toDropbox()} title={project.dropbox ? '' : 'Link this job to a client in Clients first'}>Save to Dropbox</button>
          </div>
          {kind === 'shop' && (
            <>
              <h3>Full shop packet</h3>
              <p className="hint">These shop drawings, a face frame assembly sheet for each different face frame, and the job materials, on {papers[d.paper].label}.</p>
              <div className="order-actions">
                <button className="primary" disabled={busy} onClick={() => download('packet')}>Download the packet</button>
                <button disabled={busy || !project.dropbox} onClick={() => toDropbox('packet')}>Save packet to Dropbox</button>
              </div>
              <h3>Cut lists</h3>
              <p className="hint">A separate file on 8-1/2 × 11: the plywood cut diagrams (every part numbered), the face frame cut list (rip widths, boards, crosscuts), then the part labels numbered to match the cut diagrams.</p>
              <Field label="Labels on" htmlFor="dw-labels">
                <select id="dw-labels" value={labelFmt} onChange={(e) => setLabelFmt(e.target.value as LabelFormat)}>
                  {(Object.keys(labelFormats) as LabelFormat[]).map((k) => <option key={k} value={k}>{labelFormats[k].name}</option>)}
                </select>
              </Field>
              <div className="order-actions">
                <button className="primary" disabled={busy} onClick={() => download('cuts')}>Download the cut lists</button>
                <button disabled={busy || !project.dropbox} onClick={() => toDropbox('cuts')}>Save cut lists to Dropbox</button>
              </div>
            </>
          )}
          {msg && <p className="hint" role="status">{msg}</p>}
          <p className="hint">To print: Download (or open the Dropbox copy), open the file in Safari or Chrome and print from there. Cabinet Studio can’t open the print window itself. Print at 100% (actual size) to {papers[d.paper].label} paper, or Save as PDF, and the scales on each sheet hold.</p>
        </Section>
      </div>
    </aside>
  );
}

/* ---------- Middle: the sheets ---------- */

/** What's open for editing on a sheet: a dimension, or a note (new or existing), placed where it was clicked. */
type Pop =
  | { kind: 'dim'; id: string; text: string; measured: string; hidden: boolean; x: number; y: number; /** A dimension added by hand: its view and id, so it can be deleted. */ added?: string }
  | { kind: 'note'; sheet: string; id?: string; px: number; py: number; text: string; size: number; x: number; y: number };

/**
 * The sheets on screen, and the drawings editable (the design never changes from here): click a
 * dimension to retype, hide or move it; double-click a sheet to type a note, drag a note to move
 * it; pick each view's scale in the panel; click a detail bubble to go to the detail. Zoom with the
 * buttons or Ctrl/⌘ + scroll.
 */
export function DrawingsMain() {
  const sheets = useSheets();
  const { d, put } = useDrawings();
  const P = papers[d.paper];
  // Once the sheets are on screen, measure them as the browser lays them out (tables, notes, labels)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const found = sheets.flatMap((s) => { const el = document.getElementById(`sheet-${s.id}`); return el ? measureSheet(el, s.number, d.paper) : []; });
      useMeasured.getState().set(sheets, found);
    });
    return () => cancelAnimationFrame(id);
  }, [sheets, d.paper]);
  // Start at the zoom that fits the sheet across the screen
  const fit = () => Math.max(0.3, Math.min(1, +((Math.max(600, window.innerWidth - 700) / (P.w * 96))).toFixed(2)));
  const [zoom, setZoom] = useState(fit);
  const [pop, setPop] = useState<Pop | null>(null);
  const drag = useRef<{ el: SVGRectElement; sheet: string; id: string; x0: number; y0: number; moved: boolean; dx: number; dy: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const zoomBy = (f: number) => setZoom((z) => Math.min(4, Math.max(0.25, +(z * f).toFixed(2))));
  const at = (e: { clientX: number; clientY: number }) => { const box = scroller.current!.getBoundingClientRect(); return { x: e.clientX - box.left + scroller.current!.scrollLeft, y: e.clientY - box.top + scroller.current!.scrollTop }; };

  // Adding a dimension: first point, second point, then where the dimension line goes
  const [adding, setAdding] = useState<null | { a?: Snap; b?: Snap }>(null);
  const clearMarks = () => document.querySelectorAll('.dw-snap').forEach((el) => el.remove());
  const cancelAdd = () => { clearMarks(); setAdding(null); };
  const addHint = 'Zoom in where corners are close together; the blue dot shows the point a click picks.';
  const addClick = (e: React.PointerEvent) => {
    const hit = snapAt(e);
    if (!hit) return;
    if (!adding?.a) { mark(hit); setAdding({ a: hit }); return; }
    if (adding.a.view !== hit.view) return; // both points in the same drawing
    if (!adding.b) { mark(hit); setAdding({ ...adding, b: hit }); return; }
    // The third click places the dimension line: horizontal or vertical, whichever the two points are further apart in
    const { a, b } = adding, v = a.area;
    const horiz = Math.abs(b.px - a.px) >= Math.abs(b.py - a.py);
    const toW = (px: number, py: number) => [(px - v.ox) / v.k, v.yup ? (v.oy - py) / v.k : (py - v.oy) / v.k] as const;
    const wa = toW(a.px, a.py), wb = toW(b.px, b.py);
    let dim: AddedDim;
    if (horiz) {
      const ref = Math.abs(hit.py - a.py) <= Math.abs(hit.py - b.py) ? a : b;
      dim = { id: `ad${Date.now().toString(36)}`, dir: 'h', p1: wa[0], p2: wb[0], at: toW(ref.px, ref.py)[1], off: +(ref.py - e2p(e, hit).py).toFixed(3) };
    } else {
      const ref = Math.abs(hit.px - a.px) <= Math.abs(hit.px - b.px) ? a : b;
      dim = { id: `ad${Date.now().toString(36)}`, dir: 'v', p1: wa[1], p2: wb[1], at: toW(ref.px, ref.py)[0], off: +(e2p(e, hit).px - ref.px).toFixed(3) };
    }
    if (Math.abs(dim.p2 - dim.p1) < 1 / 64) { cancelAdd(); return; }
    const added = { ...(d.edits?.added ?? {}) };
    added[a.view] = [...(added[a.view] ?? []), dim];
    put({ edits: { ...d.edits, added } });
    cancelAdd();
  };
  const deleteAdded = (key: string, id: string) => {
    const [view, aid] = key.split('|');
    const added = { ...(d.edits?.added ?? {}) };
    added[view] = (added[view] ?? []).filter((x) => x.id !== aid);
    if (!added[view].length) delete added[view];
    const nd = { ...(d.edits?.dims ?? {}) };
    delete nd[id];
    put({ edits: { ...d.edits, added, dims: nd } });
  };

  const dims = d.edits?.dims ?? {};
  const putDim = (id: string, patch: DimEdit | null) => {
    const next = { ...dims };
    const v = patch ? { ...dims[id], ...patch } : {};
    (Object.keys(v) as (keyof DimEdit)[]).forEach((k) => (v[k] === undefined || v[k] === '' || v[k] === 0 || v[k] === false) && delete v[k]);
    if (Object.keys(v).length) next[id] = v; else delete next[id];
    put({ edits: { ...d.edits, dims: next } });
  };
  const texts = d.texts ?? {};
  const putText = (sheet: string, list: SheetText[]) => {
    const next = { ...texts, [sheet]: list };
    if (!list.length) delete next[sheet];
    put({ texts: next });
  };

  // What was pressed: the click's own target can shift if the page moves under the pointer
  const pressed = useRef<{ dim: SVGRectElement | null; x: number; y: number } | null>(null);
  const down = (e: React.PointerEvent) => {
    if (adding) return;
    pressed.current = { dim: (e.target as Element).closest('rect.hit[data-dim]') as SVGRectElement | null, x: e.clientX, y: e.clientY };
    const el = (e.target as Element).closest('rect.hit[data-note]') as SVGRectElement | null;
    if (!el || e.button !== 0) return;
    drag.current = { el, sheet: el.dataset.sheet!, id: el.dataset.note!, x0: e.clientX, y0: e.clientY, moved: false, dx: 0, dy: 0 };
    el.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    // Adding a dimension: show the point a click would pick
    if (adding) {
      document.querySelectorAll('.dw-snap-hover').forEach((el) => el.remove());
      const s = snapAt(e);
      if (s) { const c = mark(s); c.setAttribute('class', 'dw-snap dw-snap-hover'); }
      return;
    }
    const g = drag.current;
    if (!g) return;
    const dx = (e.clientX - g.x0) / (96 * zoom), dy = (e.clientY - g.y0) / (96 * zoom);
    if (!g.moved && Math.hypot(dx, dy) * 96 * zoom < 4) return;
    g.moved = true; g.dx = dx; g.dy = dy;
    // Move the note and its target together while dragging
    g.el.setAttribute('transform', `translate(${dx} ${dy})`);
    (g.el.previousElementSibling as SVGElement | null)?.setAttribute('transform', `translate(${dx} ${dy})`);
  };
  const up = (e: React.PointerEvent) => {
    if (adding) { if (e.button === 0) addClick(e); return; }
    const pr = pressed.current;
    pressed.current = null;
    if (pr?.dim && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) < 6) {
      const ds = pr.dim.dataset;
      setPop({ kind: 'dim', id: ds.dim!, text: dims[ds.dim!]?.text ?? '', measured: ds.measured ?? ds.text ?? '', hidden: !!ds.hidden, added: ds.added, ...at(e) });
      return;
    }
    const g = drag.current;
    drag.current = null;
    if (!g) return;
    const list = texts[g.sheet] ?? [];
    const t = list.find((x) => x.id === g.id);
    if (!t) return;
    if (g.moved) { putText(g.sheet, list.map((x) => (x.id === g.id ? { ...x, x: +(x.x + g.dx).toFixed(3), y: +(x.y + g.dy).toFixed(3) } : x))); return; }
    const p = at(e);
    setPop({ kind: 'note', sheet: g.sheet, id: t.id, px: t.x, py: t.y, text: t.text, size: t.size ?? 0.11, ...p });
  };
  const click = (e: React.MouseEvent) => {
    const t = e.target as Element;
    const go = t.closest('[data-field="goto"]') as SVGElement | null;
    if (go?.dataset.sheet) document.getElementById(`sheet-${go.dataset.sheet}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // Double-click an empty spot on a sheet: a new note there
  const dbl = (e: React.MouseEvent) => {
    if (adding) return;
    const t = e.target as Element;
    if (t.closest('rect.hit')) return;
    const sh = t.closest('.dw-sheet') as HTMLElement | null;
    if (!sh) return;
    const r = sh.getBoundingClientRect();
    setPop({ kind: 'note', sheet: sh.id.replace(/^sheet-/, ''), px: +((e.clientX - r.left) / (96 * zoom)).toFixed(3), py: +((e.clientY - r.top) / (96 * zoom) - 0.08).toFixed(3), text: '', size: 0.11, ...at(e) });
  };
  const wheel = (e: React.WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1);
  };
  const saveNote = (text: string, size: number) => {
    if (!pop || pop.kind !== 'note') return;
    const list = texts[pop.sheet] ?? [];
    if (!text.trim()) putText(pop.sheet, list.filter((x) => x.id !== pop.id));
    else if (pop.id) putText(pop.sheet, list.map((x) => (x.id === pop.id ? { ...x, text, size } : x)));
    else putText(pop.sheet, [...list, { id: `t${Date.now().toString(36)}`, x: pop.px, y: pop.py, text, size }]);
    setPop(null);
  };
  const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onClick: (e: React.MouseEvent) => e.stopPropagation(), onDoubleClick: (e: React.MouseEvent) => e.stopPropagation() };

  return (
    <main className="stage drawings-stage">
      <style>{sheetCss + `@media print{@page{size:${P.w}in ${P.h}in;margin:0}}`}</style>
      <div className="dw-bar">
        {adding ? (
          <>
            <b>{!adding.a ? 'Click the first point' : !adding.b ? 'Click the second point' : 'Click where the dimension line goes'}</b>
            <span className="muted dw-hint" title={`Snaps to corners and line ends. ${addHint} Esc to stop.`}>Snaps to corners and line ends. {addHint} Esc to stop.</span>
            <button className="mini" onClick={cancelAdd}>Cancel</button>
          </>
        ) : (
          <>
            <button className="mini primary" onClick={() => setAdding({})}>Add dimension</button>
            <span className="muted dw-hint" title="Click a dimension to change it; double-click a sheet to add a note">{sheets.length} sheet{sheets.length === 1 ? '' : 's'} · click a dimension to change it · double-click a sheet to add a note</span>
          </>
        )}
        <span className="grow" />
        <button className="icon-btn" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>−</button>
        <span className="muted dw-zoom">{Math.round(zoom * 100)}%</span>
        <button className="icon-btn" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>+</button>
        <button className="mini" onClick={() => setZoom(fit())}>Fit</button>
      </div>
      <div className={`dw-scroll${adding ? ' adding' : ''}`} tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape' && adding) cancelAdd(); }} ref={scroller} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click} onDoubleClick={dbl} onWheel={wheel}>
        {!sheets.length && <p className="hint" style={{ padding: 20 }}>Add cabinets in Design to make drawings.</p>}
        {sheets.map((s) => (
          <div key={s.id} id={`sheet-${s.id}`} className="dw-sheet" style={{ width: `${P.w * 96 * zoom}px`, height: `${P.h * 96 * zoom}px` }}>
            <SheetSvg svg={s.svg} zoom={zoom} w={P.w} h={P.h} />
          </div>
        ))}
        {pop?.kind === 'dim' && (
          <form className="dw-pop" style={{ left: pop.x, top: pop.y }} {...stop} onSubmit={(e) => { e.preventDefault(); putDim(pop.id, { text: String(new FormData(e.currentTarget).get('t') ?? '').trim() || undefined }); setPop(null); }}>
            <label htmlFor="dw-dt">Dimension ({pop.measured})</label>
            <input id="dw-dt" name="t" autoFocus defaultValue={pop.text} placeholder={pop.measured} onKeyDown={(e) => { if (e.key === 'Escape') setPop(null); }} />
            <button className="mini primary">Set text</button>
            <button type="button" className="mini" title="Move it further from the drawing" onClick={() => putDim(pop.id, { off: +((dims[pop.id]?.off ?? 0) + 0.12).toFixed(2) })}>Out</button>
            <button type="button" className="mini" title="Move it closer to the drawing" onClick={() => putDim(pop.id, { off: +((dims[pop.id]?.off ?? 0) - 0.12).toFixed(2) })}>In</button>
            <button type="button" className="mini" onClick={() => { putDim(pop.id, { hidden: !pop.hidden }); setPop(null); }}>{pop.hidden ? 'Show' : 'Hide'}</button>
            <button type="button" className="mini" onClick={() => { putDim(pop.id, null); setPop(null); }}>Reset</button>
            {pop.added && <button type="button" className="mini danger" onClick={() => { deleteAdded(pop.added!, pop.id); setPop(null); }}>Delete</button>}
            <button type="button" className="mini" onClick={() => setPop(null)}>Close</button>
          </form>
        )}
        {pop?.kind === 'note' && (
          <form className="dw-pop note" style={{ left: pop.x, top: pop.y }} {...stop} onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); saveNote(String(f.get('t') ?? ''), Number(f.get('s')) || 0.11); }}>
            <label htmlFor="dw-nt">{pop.id ? 'Note on the sheet' : 'New note here'}</label>
            <textarea id="dw-nt" name="t" rows={2} autoFocus defaultValue={pop.text} placeholder="Type the note" onKeyDown={(e) => { if (e.key === 'Escape') setPop(null); }} />
            <select name="s" aria-label="Text size" defaultValue={String(pop.size)}>
              <option value="0.09">Small</option><option value="0.11">Normal</option><option value="0.15">Large</option>
            </select>
            <button className="mini primary">{pop.id ? 'Save' : 'Add'}</button>
            {pop.id && <button type="button" className="mini" onClick={() => saveNote('', pop.size)}>Delete</button>}
            <button type="button" className="mini" onClick={() => setPop(null)}>Cancel</button>
          </form>
        )}
      </div>
      {/* What prints: the same sheets at true size, outside the app's layout */}
      {createPortal(
        <div className="dw-print" aria-hidden>
          {sheets.map((s) => <div key={s.id} className="dw-page" style={{ width: `${P.w}in`, height: `${P.h}in` }} dangerouslySetInnerHTML={{ __html: s.svg }} />)}
        </div>,
        document.body,
      )}
    </main>
  );
}

/* ---------- Right: the sheet index ---------- */

/**
 * A revision across the whole job: every room's drawings to the same number, each room's changes
 * listed and its cabinets marked, the issue kept on the job with stable cabinet ids, and the issued
 * customer set saved into the client's Dropbox folder (Drawings issued) so it's kept as it went out.
 */
function JobRevision() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const plan = useMemo(() => jobRevisionPlan(project), [project]);
  const issues = project.drawingIssues ?? [];
  const issue = async () => {
    const p = useStore.getState().project;
    const next = logActivity(issueJobRevision(p, note, designFingerprint(p), altRef(p)), 'revision', `Drawings revision ${plan.rev} issued for every room`);
    commit(() => next);
    setOpen(false); setNote('');
    if (!next.dropbox) { setMsg(`Rev ${plan.rev} issued for every room.`); return; }
    try {
      const d = drawingsOf(next);
      const stamp = new Date().toISOString().slice(0, 10);
      const name = `Rev ${plan.rev} ${stamp} - Drawings.html`;
      const folder = `${next.dropbox.path}/Drawings issued`;
      await writeFile(folder, name, asciiHtml(setDocument(`${next.name} - Drawings - Rev ${plan.rev}`, jobCustomerSet(await withPictures(next)), d.paper)));
      commit((cur) => ({ ...cur, drawingIssues: (cur.drawingIssues ?? []).map((x) => (x.rev === plan.rev ? { ...x, saved: [`${folder}/${name}`] } : x)) }));
      setMsg(`Rev ${plan.rev} issued for every room; the set as issued is in ${folder}.`);
    } catch (e) { setMsg(`Rev ${plan.rev} issued, but the set wasn’t saved to Dropbox: ${(e as Error).message}`); }
  };
  return (
    <Section title="Revision for the whole job">
      <p className="hint">Every room’s drawings go to the same revision, each listing its own changes; the cabinets that changed are marked by tag and kept by their permanent ids.</p>
      {!open ? <button className="mini" onClick={() => setOpen(true)}>Issue Rev {plan.rev}…</button> : (
        <div className="rev-form">
          <ul className="rev-list">{plan.rooms.map((r) => <li key={r.id}><b>{r.name}</b>: {r.lines.length ? r.lines.join('; ') : 'no changes'}</li>)}</ul>
          <Field label="Note for every room (optional; prints first)" htmlFor="jr-note"><textarea id="jr-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="order-actions"><button className="mini primary" onClick={() => void issue()}>Issue Rev {plan.rev}</button><button className="mini" onClick={() => setOpen(false)}>Cancel</button></div>
        </div>
      )}
      {issues.length > 0 && <ul className="rev-list">{[...issues].reverse().map((x) => <li key={x.rev}><b>Rev {x.rev}</b> {x.date}{x.altName ? ` (${x.altName})` : ''}: {x.rooms.filter((r) => r.lines.length).map((r) => `${r.name} ${r.tags.join(', ') || 'changed'}`).join('; ') || 'no changes'}{x.saved ? ' · kept in Dropbox' : ''}</li>)}</ul>}
      {msg && <p className="hint">{msg}</p>}
    </Section>
  );
}

/** Drawing QA for the set on screen, sheet by sheet, each with a way to go to its sheet; orphaned dimension edits with remove and reattach. */
function DrawingQaSection() {
  const { sheets, drawn } = useSheetsAndDims();
  const { d, put } = useDrawings();
  const measured = useMeasured();
  // Measured on screen beats estimated: for a sheet that's been measured, its measured border and
  // overlap findings replace the estimated ones
  const findings = useMemo(() => {
    const est = drawingQA(sheets, d.paper, d.edits, drawn);
    if (measured.key !== sheets) return est;
    const done = new Set(sheets.map((s) => s.number));
    return [...measured.findings, ...est.filter((f) => !(done.has(f.sheet) && (f.kind === 'outside' || f.kind === 'overlap')))].sort((a, b) => ['block', 'warn', 'info'].indexOf(a.level) - ['block', 'warn', 'info'].indexOf(b.level));
  }, [sheets, d, drawn, measured]);
  const orphans = useMemo(() => orphanEdits(d.edits, drawn), [d.edits, drawn]);
  const go = (n: string) => document.getElementById(`sheet-${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const dims = (fn: (m: Record<string, DimEdit>) => Record<string, DimEdit>) => { const next = fn({ ...d.edits?.dims }); put({ edits: { ...d.edits, dims: Object.keys(next).length ? next : undefined } }); };
  const count = (l: QaFinding['level']) => findings.filter((f) => f.level === l && f.kind !== 'orphan').length;
  const shown = findings.filter((f) => f.kind !== 'orphan');
  return (
    <Section title="Check the drawings">
      <p className={count('block') ? 'warn' : 'hint'}>{count('block')} to fix before printing · {count('warn')} to look at · {count('info')} notes</p>
      {shown.length > 0 && (
        <ul className="qa-list">
          {shown.slice(0, 40).map((f, i) => (
            <li key={i} className={`qa-${f.level}`}>
              <button className="link-btn" onClick={() => go(f.sheet)}>{f.sheet}</button> {f.level === 'block' ? 'Fix: ' : f.level === 'warn' ? 'Check: ' : ''}{f.message}
            </li>
          ))}
        </ul>
      )}
      {orphans.length > 0 && (
        <>
          <h4>Dimension edits that no longer fit the design</h4>
          <p className="hint">The design changed under these, so they’re not applied (never shown on a dimension they weren’t made for). Move one to the dimension now there, or remove it.</p>
          <ul className="qa-list">
            {orphans.map((o) => {
              const e = d.edits!.dims![o.id];
              const [view, dir, a, b] = o.id.split('|');
              return (
                <li key={o.id}>
                  {view} {dir === 'h' ? 'width' : 'height'} {a}–{b}: {e.text ? `“${e.text}”` : e.hidden ? 'hidden' : 'moved'}{' '}
                  {o.nearest && <button className="mini" title={`Move it to ${o.nearest}`} onClick={() => dims((m) => { m[o.nearest!] = { ...m[o.nearest!], ...e }; delete m[o.id]; return m; })}>Move to the dimension there now</button>}{' '}
                  <button className="mini" onClick={() => dims((m) => { delete m[o.id]; return m; })}>Remove</button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p className="hint">Checked as drawn: anything past the sheet border, the scale each view is drawn at against what the sheet says, the scale bar, dimension figures over each other, runs with no overall, and dimension text typed over the model’s (printed in italics).</p>
    </Section>
  );
}

export function DrawingsPanel() {
  const sheets = useSheets();
  const { d, put } = useDrawings();
  const sc = d.edits?.scales ?? {};
  const setScale = (key: string, v: number | null) => {
    const next = { ...sc };
    if (v == null) delete next[key]; else next[key] = v;
    put({ edits: { ...d.edits, scales: next } });
  };
  const hidden = Object.values(d.edits?.dims ?? {}).filter((x) => x.hidden).length;
  const edited = Object.keys(d.edits?.dims ?? {}).length;
  const notes = Object.values(d.texts ?? {}).reduce((t, l) => t + l.length, 0);
  return (
    <aside className="panel">
      <div className="panel-body">
        <DrawingQaSection />
        <Section title="Sheets">
          <ul className="sheet-list">
            {sheets.map((s) => (
              <li key={s.id}>
                <button onClick={() => document.getElementById(`sheet-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><b>{s.number}</b> {s.title}</button>
                {(s.views ?? []).map((v) => (
                  <div key={v.key} className="view-scale">
                    <span className="muted">{v.label}</span>
                    <select aria-label={`Scale of ${v.label}`} className={sc[v.key] != null ? 'overridden' : ''} value={sc[v.key] ?? ''} onChange={(e) => setScale(v.key, e.target.value ? Number(e.target.value) : null)}>
                      <option value="">Fit ({scaleName(v.fit)})</option>
                      {scales.filter((x) => x <= 3).map((x) => <option key={x} value={x}>{scaleName(x)}{x > v.fit ? ' (may not fit)' : ''}</option>)}
                    </select>
                  </div>
                ))}
              </li>
            ))}
          </ul>
          <p className="hint">Drawings come straight from the design, so they change when it does. Changes made here (scales, dimensions, notes) only change the drawings. Start a new revision before sending an updated set.</p>
          {(edited > 0 || notes > 0) && (
            <p className="hint">
              {edited ? `${edited} dimension${edited === 1 ? '' : 's'} changed${hidden ? ` (${hidden} hidden, shown dashed red here, not on paper)` : ''}. ` : ''}{notes ? `${notes} note${notes === 1 ? '' : 's'} on sheets. ` : ''}
              {edited > 0 && <button className="link-btn" onClick={() => put({ edits: { ...d.edits, dims: undefined } })}>Reset all dimensions</button>}
            </p>
          )}
        </Section>
      </div>
    </aside>
  );
}

/** On the design view: add what's on screen to the customer set's 3D views sheet. */
export function ShotButton() {
  const [done, setDone] = useState('');
  const commit = useStore((s) => s.commit);
  const grab = async () => {
    useStore.getState().select(null);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const canvas = document.querySelector<HTMLCanvasElement>('.stage canvas');
    if (!canvas) return;
    const flat = document.createElement('canvas');
    flat.width = canvas.width; flat.height = canvas.height;
    const g = flat.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, flat.width, flat.height);
    g.drawImage(canvas, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => flat.toBlob(ok, 'image/jpeg', 0.9));
    if (!blob) return;
    // Smaller than the cover: up to eight of these ride along in the design
    const url = await blobToDataUrl(await shrinkImage(blob, 1400, 0.82));
    let n = 0;
    commit((p) => { const d = drawingsOf(p); const shots = [...(d.shots ?? []), { url, label: `View ${(d.shots?.length ?? 0) + 1}` }].slice(-8); n = shots.length; return { ...p, drawings: { ...d, shots } }; });
    setDone(`Added (${n})`);
    setTimeout(() => setDone(''), 2000);
  };
  return <button onClick={grab} title="Add this view to the 3D views sheet of the customer drawings (name it in Drawings)">{done || 'Add to drawings'}</button>;
}

/** On the design view: save what's on screen as the drawing set's cover. */
export function CoverButton() {
  const [done, setDone] = useState(false);
  const commit = useStore((s) => s.commit);
  const grab = async () => {
    useStore.getState().select(null);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const canvas = document.querySelector<HTMLCanvasElement>('.stage canvas');
    if (!canvas) return;
    const flat = document.createElement('canvas');
    flat.width = canvas.width; flat.height = canvas.height;
    const g = flat.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, flat.width, flat.height);
    g.drawImage(canvas, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => flat.toBlob(ok, 'image/jpeg', 0.9));
    if (!blob) return;
    const url = await blobToDataUrl(await shrinkImage(blob, 1800, 0.85));
    commit((p) => ({ ...p, drawings: { ...drawingsOf(p), cover: url } }));
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };
  return <button onClick={grab} title="Use this view on the cover of the drawings">{done ? 'Cover saved' : 'Use as cover'}</button>;
}

/* ---------- Adding dimensions: where a click lands on a sheet, snapped to the drawing ---------- */

interface VArea { view: string; x: number; y: number; w: number; h: number; ox: number; oy: number; k: number; yup: boolean }
interface Snap { view: string; area: VArea; px: number; py: number; svg: SVGSVGElement }

/** A pointer position as paper inches on the sheet's drawing. */
function e2p(e: { clientX: number; clientY: number }, s: { svg: SVGSVGElement }): { px: number; py: number } {
  const m = s.svg.getScreenCTM();
  if (!m) return { px: 0, py: 0 };
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return { px: pt.x, py: pt.y };
}

/** The drawing under the pointer and the nearest corner or line end to snap to (or the point itself). */
function snapAt(e: React.PointerEvent): Snap | null {
  const sheet = (e.target as Element).closest('.dw-sheet');
  const svg = sheet?.querySelector('svg') as SVGSVGElement | null;
  if (!svg) return null;
  const { px, py } = e2p(e, { svg });
  const areas: VArea[] = [...svg.querySelectorAll('rect.varea')].map((r) => {
    const g = (k: string) => parseFloat(r.getAttribute(k) ?? '0');
    return { view: r.getAttribute('data-view') ?? '', x: g('x'), y: g('y'), w: g('width'), h: g('height'), ox: g('data-ox'), oy: g('data-oy'), k: g('data-k'), yup: r.getAttribute('data-yup') === '1' };
  }).filter((a) => px >= a.x && px <= a.x + a.w && py >= a.y && py <= a.y + a.h).sort((a, b) => a.w * a.h - b.w * b.h);
  const area = areas[0];
  if (!area) return null;
  // Corners and line ends of the drawing itself (not its dimensions, labels or click targets)
  const skip = (el: Element) => /\b(hit|varea|d|tk|dt|dw-snap|dw-snap-hover)\b/.test(el.getAttribute('class') ?? '');
  const pts: [number, number][] = [];
  const num = (el: Element, k: string) => parseFloat(el.getAttribute(k) ?? 'NaN');
  for (const el of svg.querySelectorAll('line, rect, polygon, polyline')) {
    if (skip(el)) continue;
    if (el.tagName === 'line') pts.push([num(el, 'x1'), num(el, 'y1')], [num(el, 'x2'), num(el, 'y2')]);
    else if (el.tagName === 'rect') { const x = num(el, 'x'), y = num(el, 'y'), w = num(el, 'width'), h = num(el, 'height'); pts.push([x, y], [x + w, y], [x, y + h], [x + w, y + h]); }
    else for (const q of (el.getAttribute('points') ?? '').trim().split(/\s+/)) { const [x, y] = q.split(',').map(Number); pts.push([x, y]); }
  }
  // Within about 14 screen pixels, whatever the zoom
  const scale = svg.getScreenCTM()?.a || 96;
  let best: [number, number] | null = null, bd = 14 / scale;
  for (const [x, y] of pts) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < area.x || x > area.x + area.w || y < area.y || y > area.y + area.h) continue;
    const dd = Math.hypot(x - px, y - py);
    if (dd < bd) { bd = dd; best = [x, y]; }
  }
  return { view: area.view, area, px: best ? best[0] : px, py: best ? best[1] : py, svg };
}

/** A small mark where a point was picked, until the dimension is placed. */
function mark(s: Snap): SVGCircleElement {
  const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  c.setAttribute('class', 'dw-snap');
  c.setAttribute('cx', String(s.px)); c.setAttribute('cy', String(s.py)); c.setAttribute('r', '0.03');
  s.svg.appendChild(c);
  return c;
}

/** Drawing templates: apply the owner's saved settings to this job, save this job's as a template, set the default. */
function TemplatePanel() {
  const { project, d, put } = useDrawings();
  const commit = useStore((st) => st.commit);
  const lib = useShop((st) => st.templates);
  const list = useMemo(() => Object.values(lib).sort((a, b) => a.name.localeCompare(b.name)), [lib]);
  const [name, setName] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => { void startShop(); }, []);
  // A job that hasn't chosen a template takes the default, once
  useEffect(() => { if (!project.drawings?.template && list.some((t) => t.isDefault)) commit((p) => withDefaultTemplate(p, list)); }, [list.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const omit = d.omit ?? [];
  return (
    <Section title="Template">
      <div className="grid2">
        <Field label="Use a template" htmlFor="dw-tpl">
          <select id="dw-tpl" value={d.template?.id ?? ''} onChange={(e) => { const t = lib[e.target.value]; if (t) commit((p) => applyTemplate(p, t)); }}>
            <option value="">{d.template ? `${d.template.name} (as applied)` : 'None'}</option>
            {list.map((t) => <option key={t.id} value={t.id}>{t.name}{t.isDefault ? ' (default)' : ''}</option>)}
          </select>
        </Field>
        <div className="order-actions" style={{ alignSelf: 'end' }}><button className="mini" onClick={() => setOpen(!open)}>{open ? 'Done' : 'Edit settings'}</button></div>
      </div>
      {open && (
        <div className="template-edit">
          <fieldset className="checks"><legend className="hint">Customer set: sheets to include</legend>
            {(Object.keys(optionalSheetLabel) as OptionalSheet[]).map((k) => <label key={k}><input type="checkbox" checked={!omit.includes(k)} onChange={() => put({ omit: omit.includes(k) ? omit.filter((x) => x !== k) : [...omit, k] })} /> {optionalSheetLabel[k]}</label>)}
          </fieldset>
          <label className="chk-row"><input type="checkbox" checked={!d.noLogo} onChange={(e) => put({ noLogo: !e.target.checked })} /> Logo in the title block</label>
          <Field label="Title block company lines (one per line: name, address, phone, licenses)" htmlFor="dw-tc"><textarea id="dw-tc" rows={4} value={(d.titleCompany ?? COMPANY).join('\n')} onChange={(e) => put({ titleCompany: e.target.value.split('\n').slice(0, 4) })} /></Field>
          <Field label="Standard notes (on the cover, before this job’s notes)" htmlFor="dw-sn"><textarea id="dw-sn" rows={3} value={d.stdNotes ?? ''} onChange={(e) => put({ stdNotes: e.target.value })} /></Field>
          <Field label="Furniture engineering sets: added disclaimer (the engineering note always stays)" htmlFor="dw-dc"><textarea id="dw-dc" rows={2} value={d.disclaimer ?? ''} onChange={(e) => put({ disclaimer: e.target.value })} /></Field>
          <Field label="Standard installation notes (install set)" htmlFor="dw-in"><textarea id="dw-in" rows={3} value={d.installNotes ?? ''} onChange={(e) => put({ installNotes: e.target.value })} /></Field>
          <div className="grid2">
            <Field label="Save these as a template" htmlFor="dw-tn"><input id="dw-tn" value={name} placeholder="Template name" onChange={(e) => setName(e.target.value)} /></Field>
            <div className="order-actions" style={{ alignSelf: 'end' }}>
              <button className="mini" disabled={!name.trim()} onClick={() => { const t = newTemplate(name.trim(), d); void saveTemplate(t); commit((p) => applyTemplate(p, t)); setName(''); }}>Save template</button>
              {d.template && lib[d.template.id] && <button className="mini" onClick={() => void saveTemplate({ ...newTemplate(lib[d.template!.id].name, d), id: d.template!.id, isDefault: lib[d.template!.id].isDefault })}>Update “{lib[d.template.id].name}”</button>}
              {d.template && lib[d.template.id] && !lib[d.template.id].isDefault && <button className="mini" onClick={() => void saveTemplate({ ...lib[d.template!.id], isDefault: true })}>Make it the default</button>}
            </div>
          </div>
          <p className="hint">A template sets the paper, the sheets, the title block and the standard notes. It doesn’t change the drawings themselves: revisions, dimension edits and the drawing checks work as before.</p>
        </div>
      )}
      {d.template && <p className="hint">Template: {d.template.name}.</p>}
    </Section>
  );
}
