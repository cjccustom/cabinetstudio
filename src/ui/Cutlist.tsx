import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { asciiHtml } from '../dropbox';
import type { Project } from '../model/types';
import { cutStock, defaultCutlist, designParts, optimizerParts, partsCsv, sheetPrice, type CutlistData, type ExtraPart } from '../model/cutlist';
import { optimize, type MaterialResult, type SheetLayout, type Stock } from '../model/optimizer';
import { uid } from '../model/defaults';
import { fmt } from '../units';
import { Field, LengthInput, Section } from './fields';
import { labelDocument, labelFormats, partLabels, type LabelFormat } from '../drawings/labels';
import { capability, type Downloads } from '../runtime';
import { useShop, saveOffcut, deleteOffcut, type StockOffcut } from '../shop/shop';
import { askConfirm } from './Confirm';
import { cncLayouts, cncOf, defaultCnc, layerGuide, partOps, sheetDxf, sheetOps, type CncOp, type CncSettings } from '../model/cnc';
import { zipStored } from '../export/xlsx';
import { HeldBack, useBlocks, useChecks } from './Checks';
import { BackSheetsNote } from './BackSheetsNote';
import { camOf, defaultTools, posts, sheetGcode, sheetProgram, type CamSettings, type PostId, type Tool, type ToolJob } from '../model/toolpath';
import { saveMachine } from '../shop/shop';

/** Save a file the way the rest of the app does: through the viewer's download prompt, or a plain link. */
async function saveFile(name: string, blob: Blob): Promise<string> {
  try {
    const downloads = await capability<Downloads>('downloads');
    if (downloads) await downloads.save({ filename: name.replace(/[\\/:*?"<>|]/g, ''), data: blob });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]/g, ''); a.click(); }
    return '';
  } catch (e) {
    const code = (e as { code?: string }).code;
    return code === 'declined' || code === 'cancelled' ? '' : 'Couldn’t save the file.';
  }
}

/** The router's layouts and each part's machining, for the CNC cut list. */
function useCnc() {
  const project = useStore((s) => s.project);
  const cam = useCam();
  // Laid out for the profiling bit in the machine, so the bit never cuts into the next part
  const profileDia = cam.tools.find((t) => t.job === 'profile')?.dia;
  return useMemo(() => {
    const data = project.cutlist ?? defaultCutlist(project);
    const cnc = cncOf(data);
    return { results: cncLayouts(project, data, profileDia), ops: partOps(project, cnc), cnc };
  }, [project, profileDia]);
}
/** The CNC's tools and settings, shared by every job. */
function useCam(): CamSettings {
  const machine = useShop((s) => s.machine);
  return useMemo(() => camOf(machine ?? undefined), [machine]);
}
type CncView = ReturnType<typeof useCnc>;

function useCutlist() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const data = project.cutlist ?? defaultCutlist(project);
  const set = (fn: (d: CutlistData) => CutlistData) => commit((p) => ({ ...p, cutlist: fn(p.cutlist ?? defaultCutlist(p)) }));
  return { project, data, set };
}

export function useOptimized() {
  const project = useStore((s) => s.project);
  return useMemo(() => {
    const data = project.cutlist ?? defaultCutlist(project);
    return optimize(optimizerParts(project, data), cutStock(project, data, undefined, { offcuts: true }), data.options);
  }, [project]);
}

function materialsOf(p: Project, data: CutlistData) {
  return [...new Set([...designParts(p, data).map((d) => d.material), ...data.stock.map((s) => s.material), ...data.extra.map((e) => e.material)])];
}

/* ---------- Left: inputs, laid out like cutlistoptimizer.com ---------- */

export function CutlistInputs() {
  const { project, data, set } = useCutlist();
  const o = data.options;
  const mats = materialsOf(project, data);
  const setOpt = (patch: Partial<CutlistData['options']>) => set((d) => ({ ...d, options: { ...d.options, ...patch } }));
  const setStock = (id: string, patch: Partial<Stock>) => set((d) => ({ ...d, stock: d.stock.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const setExtra = (id: string, patch: Partial<ExtraPart>) => set((d) => ({ ...d, extra: d.extra.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  const missing = mats.filter((m) => !data.stock.some((s) => s.material === m));
  const cnc = cncOf(data);
  const setCnc = (patch: Partial<CncSettings>) => set((d) => ({ ...d, cnc: { ...d.cnc, ...patch } }));

  return (
    <aside className="sidebar">
      <div className="side-body">
        <Section title="Options">
          {data.method === 'cnc' ? (
            <div className="grid2">
              <Field label="Cutting bit" htmlFor="co-bit"><LengthInput id="co-bit" value={cnc.bit} onChange={(v) => setCnc({ bit: v ?? defaultCnc.bit })} /></Field>
              <Field label="Clear of sheet edges" htmlFor="co-edge"><LengthInput id="co-edge" value={cnc.edge} onChange={(v) => setCnc({ edge: v ?? defaultCnc.edge })} /></Field>
              <Field label="Cut into spoilboard (mm)" htmlFor="co-thru"><MmInput id="co-thru" value={cnc.through} onChange={(v) => setCnc({ through: v })} /></Field>
              <Field label="Shelf pin hole depth" htmlFor="co-pin"><LengthInput id="co-pin" value={cnc.pinDepth} onChange={(v) => setCnc({ pinDepth: v ?? defaultCnc.pinDepth })} /></Field>
              <Field label="DXF units" htmlFor="co-units">
                <select id="co-units" value={cnc.units} onChange={(e) => setCnc({ units: e.target.value as CncSettings['units'] })}>
                  <option value="mm">Millimetres</option>
                  <option value="in">Inches</option>
                </select>
              </Field>
              <Field label="Keep offcuts over" htmlFor="co-min"><LengthInput id="co-min" value={o.minOffcut} onChange={(v) => setOpt({ minOffcut: v! })} /></Field>
            </div>
          ) : (
          <div className="grid2">
            <Field label="Blade kerf" htmlFor="co-kerf"><LengthInput id="co-kerf" value={o.kerf} onChange={(v) => setOpt({ kerf: v! })} /></Field>
            <Field label="Edge trim" htmlFor="co-trim"><LengthInput id="co-trim" value={o.trim} onChange={(v) => setOpt({ trim: v! })} /></Field>
            <Field label="Keep offcuts over" htmlFor="co-min"><LengthInput id="co-min" value={o.minOffcut} onChange={(v) => setOpt({ minOffcut: v! })} /></Field>
          </div>
          )}
          <div className="checks">
            <label><input id="co-grain" type="checkbox" checked={o.considerGrain} onChange={(e) => setOpt({ considerGrain: e.target.checked })} /> Respect grain direction</label>
            <label><input id="co-band" type="checkbox" checked={o.bandShelves} onChange={(e) => setOpt({ bandShelves: e.target.checked })} /> Edge band shelf fronts</label>
          </div>
          <p className="hint">{data.method === 'cnc' ? 'Parts are laid out at least a bit’s width apart and kept clear of the sheet edges. Same parts, sheets and part numbers as the table saw list.' : 'Edge trim is cleaned off each factory edge before the first rip.'}</p>
        </Section>

        {data.method === 'cnc' && <MachinePanel />}

        <Section title="Stock sheets" aside={
          <button className="mini" onClick={() => set((d) => ({ ...d, stock: [...d.stock, { id: uid('stock'), label: 'Sheet', material: mats[0] ?? '3/4" plywood', length: 96, width: 48, qty: null, price: sheetPrice(mats[0] ?? '3/4"') }] }))}>Add</button>
        }>
          {missing.map((m) => (
            <p key={m} className="warn">No stock for {m}. <button className="mini" onClick={() => set((d) => ({ ...d, stock: [...d.stock, { id: uid('stock'), label: '4×8 prefinished birch', material: m, length: 96, width: 48, qty: null, price: sheetPrice(m) }] }))}>Add 4×8</button></p>
          ))}
          <div className="rows-table">
            {data.stock.map((s) => (
              <div key={s.id} className="stock-row">
                <div className="sr-head">
                <select id={`st-mat-${s.id}`} aria-label="Material" value={s.material} onChange={(e) => setStock(s.id, { material: e.target.value })}>
                  {[...new Set([...mats, s.material])].map((m) => <option key={m}>{m}</option>)}
                </select>
                <button className="icon-btn" aria-label="Remove stock" title="Remove" onClick={() => set((d) => ({ ...d, stock: d.stock.filter((x) => x.id !== s.id) }))}>×</button>
                </div>
                <div className="sr-grid">
                <Field label="Length" htmlFor={`st-l-${s.id}`}><LengthInput id={`st-l-${s.id}`} value={s.length} min={1} onChange={(v) => setStock(s.id, { length: v! })} /></Field>
                <Field label="Width" htmlFor={`st-w-${s.id}`}><LengthInput id={`st-w-${s.id}`} value={s.width} min={1} onChange={(v) => setStock(s.id, { width: v! })} /></Field>
                <Field label="Qty" htmlFor={`st-q-${s.id}`}>
                  <input id={`st-q-${s.id}`} inputMode="numeric" placeholder="any" value={s.qty ?? ''} onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setStock(s.id, { qty: Number.isFinite(n) && n > 0 ? n : null });
                  }} />
                </Field>
                <Field label="$ / sheet" htmlFor={`st-p-${s.id}`}>
                  <input id={`st-p-${s.id}`} inputMode="decimal" value={s.price || ''} placeholder="0" onChange={(e) => setStock(s.id, { price: parseFloat(e.target.value) || 0 })} />
                </Field>
                </div>
              </div>
            ))}
          </div>
          <p className="hint">Leave Qty blank for as many as needed. Give a remnant a quantity and it gets used before full sheets.</p>
        </Section>

        <Section title="Extra parts" aside={
          <button className="mini" onClick={() => set((d) => ({ ...d, extra: [...d.extra, { id: uid('xp'), label: '', material: mats[0] ?? '3/4" plywood', length: 24, width: 12, qty: 1, grain: true, band: 0, enabled: true }] }))}>Add</button>
        }>
          {data.extra.length === 0 && <p className="hint">Parts from the design are included automatically. Add anything else here: jigs, a vanity top, shop parts.</p>}
          <div className="rows-table">
            {data.extra.map((e) => (
              <div key={e.id} className="stock-row">
                <div className="sr-head">
                <input id={`xp-label-${e.id}`} aria-label="Label" placeholder="Label" value={e.label} onChange={(ev) => setExtra(e.id, { label: ev.target.value })} />
                <button className="icon-btn" aria-label="Remove part" title="Remove" onClick={() => set((d) => ({ ...d, extra: d.extra.filter((x) => x.id !== e.id) }))}>×</button>
                </div>
                <div className="sr-grid">
                <Field label="Length" htmlFor={`xp-l-${e.id}`}><LengthInput id={`xp-l-${e.id}`} value={e.length} min={0.5} onChange={(v) => setExtra(e.id, { length: v! })} /></Field>
                <Field label="Width" htmlFor={`xp-w-${e.id}`}><LengthInput id={`xp-w-${e.id}`} value={e.width} min={0.5} onChange={(v) => setExtra(e.id, { width: v! })} /></Field>
                <Field label="Qty" htmlFor={`xp-q-${e.id}`}>
                  <input id={`xp-q-${e.id}`} inputMode="numeric" value={e.qty} onChange={(ev) => setExtra(e.id, { qty: Math.max(0, parseInt(ev.target.value, 10) || 0) })} />
                </Field>
                <Field label="Material" htmlFor={`xp-m-${e.id}`}>
                  <select id={`xp-m-${e.id}`} value={e.material} onChange={(ev) => setExtra(e.id, { material: ev.target.value })}>
                    {[...new Set([...mats, e.material])].map((m) => <option key={m}>{m}</option>)}
                  </select>
                </Field>
                </div>
                <div className="sr-checks">
                <label className="inline-check"><input type="checkbox" checked={e.grain} onChange={(ev) => setExtra(e.id, { grain: ev.target.checked })} /> Grain locked</label>
                <label className="inline-check"><input type="checkbox" checked={e.band > 0} onChange={(ev) => setExtra(e.id, { band: ev.target.checked ? 1 : 0 })} /> Band one edge</label>
                <label className="inline-check"><input type="checkbox" checked={e.enabled} onChange={(ev) => setExtra(e.id, { enabled: ev.target.checked })} /> Include</label>
                </div>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </aside>
  );
}

/* ---------- Center: sheet layouts ---------- */

export function CutlistLayouts() {
  const { project, data, set } = useCutlist();
  const saw = useOptimized();
  const cncView = useCnc();
  const method = data.method ?? 'saw';
  const results = method === 'cnc' ? cncView.results : saw;
  const [showCuts, setShowCuts] = useState(true);
  const [msg, setMsg] = useState('');
  const job = project.client?.last || project.name;
  const sheetName = (m: MaterialResult, i: number) => `${job} - ${m.material.replace(/"/g, 'in')} - sheet ${i + 1} of ${m.sheets.length}.dxf`;
  const allDxf = async () => {
    const files: Record<string, string> = {};
    for (const m of cncView.results) m.sheets.forEach((sh, i) => { files[sheetName(m, i).replace(/[\\/:*?"<>|]/g, '')] = sheetDxf(sh, cncView.ops, cncView.cnc, `${job}, ${m.material}, sheet ${i + 1}`); });
    files['READ ME - layers.txt'] = layerGuide(cncView.cnc).join('\r\n') + '\r\n';
    setMsg(await saveFile(`${job} - CNC sheets.zip`, new Blob([zipStored(files)], { type: 'application/zip' })));
  };
  const count = cncView.results.reduce((t, m) => t + m.sheets.length, 0);
  const cam = useCam();
  const cncBlocks = useBlocks('cnc');
  const [showPaths, setShowPaths] = useState(false);
  const ncName = (m: MaterialResult, i: number) => sheetName(m, i).replace(/\.dxf$/, `.${posts[cam.post].ext}`);
  const totalMin = useMemo(() => (method === 'cnc' ? cncView.results.reduce((t, m) => t + m.sheets.reduce((u, sh) => u + sheetProgram(sh, cncView.ops, cncView.cnc, cam).minutes, 0), 0) : 0), [method, cncView, cam]);
  const allNc = async () => {
    const files: Record<string, string> = {};
    const stopped: string[] = [];
    for (const m of cncView.results) m.sheets.forEach((sh, i) => {
      const g = sheetGcode(sh, cncView.ops, cncView.cnc, cam, `${job}, ${m.material}, sheet ${i + 1}`);
      if (!g.ok) stopped.push(`${m.material} sheet ${i + 1}: ${g.program.blocking[0]}`);
      files[ncName(m, i).replace(/[\\/:*?"<>|]/g, '')] = g.text;
    });
    if (stopped.length) { setMsg(`No G-code written: ${stopped.length} sheet${stopped.length > 1 ? 's' : ''} won't run safely. ${stopped.slice(0, 3).join(' · ')}`); return; }
    setMsg(await saveFile(`${job} - CNC programs.zip`, new Blob([zipStored(files)], { type: 'application/zip' })));
  };
  return (
    <main className="stage cut-stage">
      <div className="cut-toolbar">
        <div className="seg" role="group" aria-label="Cut on">
          {([['saw', 'Table saw'], ['cnc', 'CNC']] as const).map(([k, label]) => (
            <button key={k} className={method === k ? 'on' : ''} aria-pressed={method === k} onClick={() => set((d) => ({ ...d, method: k === 'saw' ? undefined : k }))}>{label}</button>
          ))}
        </div>
        {method === 'saw' ? (
          <>
            <label><input id="co-showcuts" type="checkbox" checked={showCuts} onChange={(e) => setShowCuts(e.target.checked)} /> Show cut sequence</label>
            <span className="muted">Rip strips the full length first, then crosscut, then rip each piece to width. Numbers follow the order to cut.</span>
          </>
        ) : (
          <>
            <button className="primary" disabled={!count || cncBlocks.length > 0} onClick={allNc}>G-code for all {count} sheets ({posts[cam.post].name.replace(/ \(.*$/, '')})</button>
            <button disabled={!count || cncBlocks.length > 0} onClick={allDxf}>DXF for all sheets</button>
            <label><input type="checkbox" checked={showPaths} onChange={(e) => setShowPaths(e.target.checked)} /> Show toolpaths</label>
            {count > 0 && <span className="muted">About {Math.round(totalMin)} min of cutting at these feeds.</span>}
            <span className="muted">The checks here test each program against its sheet and these settings. They don’t replace setting up and proving the post on the machine: dry-run a new program above the sheet first.</span>
            <span className="muted">One DXF per sheet: outlines cut through, dados and rabbets pocketed into the inside face of the sides, shelf pin holes drilled. Each operation is on its own layer, named with its depth.</span>
            {msg && <span className="warn-text">{msg}</span>}
          </>
        )}
      </div>
      {method === 'cnc' && <div className="pad-x"><HeldBack blocks={cncBlocks} what="G-code and DXF files" /></div>}
      {method === 'cnc' && count > 0 && (
        <details className="cut-seq pad-x">
          <summary>What’s on each layer</summary>
          <ul>{layerGuide(cncView.cnc).map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="muted">The table saw cut list is still here: switch back to it any time, for any job, with the same parts and part numbers.</p>
        </details>
      )}
      {results.some((m) => m.sheets.length) && <LabelBar results={results} />}
      {results.length === 0 && <div className="empty pad"><p>No sheet-goods parts yet. Add cabinets in Design.</p></div>}
      {results.map((m) => <MaterialBlock key={m.material} m={m} showCuts={method === 'saw' && showCuts} cnc={method === 'cnc' ? { blocked: cncBlocks.length > 0, view: cncView, name: (i) => sheetName(m, i), ncName: (i) => ncName(m, i), job, onMsg: setMsg, cam, showPaths } : undefined} />)}
    </main>
  );
}

/** The tool's center path over the sheet: cutting moves in each tool's color, rapids left out. */
function PathOverlay({ prog }: { prog: ReturnType<typeof sheetProgram> }) {
  const colors = ['#c2410c', '#0f766e', '#7c3aed', '#be123c'];
  return (
    <g className="sv-paths">
      {prog.blocks.map((b, bi) => {
        let x = 0, y = 0;
        const d: string[] = [];
        for (const mv of b.moves) {
          const nx = mv.x ?? x, ny = mv.y ?? y;
          if (mv.kind === 'feed' && (nx !== x || ny !== y)) d.push(`M${x} ${y}L${nx} ${ny}`);
          [x, y] = [nx, ny];
        }
        return <path key={bi} d={d.join('')} stroke={colors[bi % colors.length]} strokeWidth={0.15} fill="none" />;
      })}
    </g>
  );
}

/** A sheet's machining drawn over its layout: pockets shaded, holes as dots, outlines with their notches. */
function CncOverlay({ ops }: { ops: { n: number; ops: CncOp[] }[] }) {
  return (
    <g>
      {ops.flatMap((p) => p.ops.map((o, i) => (o.kind === 'drill'
        ? <circle key={`${p.n}d${i}`} cx={o.at[0]} cy={o.at[1]} r={Math.max(0.2, o.dia / 2)} className="sv-drill" />
        : <polygon key={`${p.n}p${i}`} points={o.pts.map((q) => q.join(',')).join(' ')} className={o.kind === 'pocket' ? 'sv-pocket' : 'sv-outline'} />)))}
    </g>
  );
}

type CncSheetProps = { blocked: boolean; view: CncView; name: (i: number) => string; ncName: (i: number) => string; job: string; onMsg: (m: string) => void; cam: CamSettings; showPaths: boolean };
function MaterialBlock({ m, showCuts, cnc }: { m: MaterialResult; showCuts: boolean; cnc?: CncSheetProps }) {
  const area = m.sheets.reduce((s, sh) => s + sh.stock.length * sh.stock.width, 0);
  const used = m.sheets.reduce((s, sh) => s + sh.usedArea, 0);
  return (
    <section className="mat-block">
      <header>
        <h2>{m.material}</h2>
        <span className="muted">{m.sheets.length} sheet{m.sheets.length === 1 ? '' : 's'} · {area ? Math.round((100 * used) / area) : 0}% yield</span>
      </header>
      {m.unplaced.length > 0 && (
        <p className="warn">Won’t fit on any stock: {m.unplaced.map((p) => `${p.label} (${fmt(p.length)} × ${fmt(p.width)})`).join(', ')}. Add larger stock or turn off grain for these parts.</p>
      )}
      <div className="sheets">
        {m.sheets.map((sh, i) => <SheetCard key={i} sh={sh} index={i + 1} showCuts={showCuts} cnc={cnc} dxfName={cnc?.name(i)} ncName={cnc?.ncName(i)} />)}
      </div>
    </section>
  );
}

function SheetCard({ sh, index, showCuts, cnc, dxfName, ncName }: { sh: SheetLayout; index: number; showCuts: boolean; cnc?: CncSheetProps; dxfName?: string; ncName?: string }) {
  const ops = useMemo(() => (cnc ? sheetOps(sh, cnc.view.ops) : []), [sh, cnc]);
  const prog = useMemo(() => (cnc ? sheetProgram(sh, cnc.view.ops, cnc.view.cnc, cnc.cam) : null), [sh, cnc]);
  const gcode = useMemo(() => (cnc ? sheetGcode(sh, cnc.view.ops, cnc.view.cnc, cnc.cam, `${cnc.job}, ${sh.stock.material}, sheet ${index}`) : null), [sh, cnc, index]);
  const nc = async () => { if (cnc && ncName && gcode?.ok && !cnc.blocked) cnc.onMsg(await saveFile(ncName, new Blob([gcode.text], { type: 'text/plain' }))); };
  const dxf = async () => { if (cnc && dxfName) cnc.onMsg(await saveFile(dxfName, new Blob([sheetDxf(sh, cnc.view.ops, cnc.view.cnc, `${cnc.job}, ${sh.stock.material}, sheet ${index}`)], { type: 'application/dxf' }))); };
  const { length: L, width: W } = sh.stock;
  const yieldPct = Math.round((100 * sh.usedArea) / (L * W));
  const pad = 3;
  return (
    <figure className="sheet-card">
      <figcaption>
        <strong>Sheet {index}</strong>
        <span className="muted">{sh.stock.label} {fmt(L)} × {fmt(W)} · {sh.placed.length} parts · {yieldPct}%</span>
        {cnc && <button className="mini" onClick={nc} disabled={!gcode?.ok || cnc.blocked} title={gcode?.ok ? undefined : 'Fix what’s listed under this sheet first'}>G-code</button>}
        {cnc && <button className="mini" onClick={dxf} disabled={cnc.blocked}>DXF</button>}
        {prog && <span className="muted">~{Math.round(prog.minutes)} min · {prog.blocks.map((b) => `T${b.tool.slot}`).join(', ')}</span>}
      </figcaption>
      {gcode && gcode.program.blocking.length > 0 && <p className="warn"><b>G-code held back:</b> {gcode.program.blocking.slice(0, 6).join(' ')}{gcode.program.blocking.length > 6 ? ` …and ${gcode.program.blocking.length - 6} more.` : ''}</p>}
      {prog && prog.warnings.length > 0 && <p className="warn">{prog.warnings.join(' ')}</p>}
      <svg viewBox={`${-pad} ${-pad} ${L + 2 * pad} ${W + 2 * pad}`} className="sheet-svg" role="img" aria-label={`Sheet ${index} layout`}>
        <rect x={0} y={0} width={L} height={W} className="sv-sheet" />
        {sh.offcuts.map((o, i) => <rect key={`o${i}`} x={o.x} y={o.y} width={o.l} height={o.w} className="sv-offcut" />)}
        {sh.placed.map((p) => {
          // Tall, narrow parts get their label turned to run along them
          const vertical = p.w > p.l * 1.3;
          const along = vertical ? p.w : p.l;
          const across = vertical ? p.l : p.w;
          const fs = Math.min(2.4, across / 3.2, along / 9);
          const showText = fs >= 1.1;
          const twoLines = across > fs * 3.4;
          const cx = p.x + p.l / 2;
          const cy = p.y + p.w / 2;
          const grainH = !p.rotated; // grain runs along the sheet length unless the part was turned
          return (
            <g key={p.n}>
              <rect x={p.x} y={p.y} width={p.l} height={p.w} className={`sv-part${p.part.grain ? '' : ' free'}`}>
                <title>{`#${p.n} ${p.part.label}: ${fmt(p.part.length)} × ${fmt(p.part.width)}${p.rotated ? ' (turned)' : ''}`}</title>
              </rect>
              {p.part.grain && (grainH
                ? <line x1={p.x + 1.5} x2={p.x + Math.min(p.l - 1.5, 8)} y1={p.y + p.w - 1.2} y2={p.y + p.w - 1.2} className="sv-grain" />
                : <line x1={p.x + 1.2} x2={p.x + 1.2} y1={p.y + p.w - 1.5} y2={p.y + p.w - Math.min(p.w - 1.5, 8)} className="sv-grain" />)}
              <g transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined}>
                {showText ? (
                  <text x={cx} y={cy} className="sv-label" fontSize={fs} textAnchor="middle" dominantBaseline="middle">
                    <tspan x={cx} dy={twoLines ? -fs * 0.6 : 0}>{`${p.n}  ${p.part.label}`}</tspan>
                    {twoLines && <tspan x={cx} dy={fs * 1.25} className="sv-dim">{`${fmt(p.part.length)} × ${fmt(p.part.width)}`}</tspan>}
                  </text>
                ) : (
                  <text x={cx} y={cy} className="sv-label" fontSize={Math.max(0.9, Math.min(across * 0.6, 1.6))} textAnchor="middle" dominantBaseline="middle">{p.n}</text>
                )}
              </g>
            </g>
          );
        })}
        {cnc && <CncOverlay ops={ops} />}
        {cnc?.showPaths && prog && <PathOverlay prog={prog} />}
        {showCuts && sh.cuts.map((c) => (
          <g key={`c${c.n}`}>
            <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} className={`sv-cut ${c.kind}`} />
            <circle cx={c.kind === 'rip' ? c.x1 + 1.6 : c.x1} cy={c.kind === 'rip' ? c.y1 : c.y1 + 1.6} r={1.15} className="sv-cut-dot" />
            <text x={c.kind === 'rip' ? c.x1 + 1.6 : c.x1} y={c.kind === 'rip' ? c.y1 : c.y1 + 1.6} className="sv-cut-n" fontSize={1.25} textAnchor="middle" dominantBaseline="central">{c.n}</text>
          </g>
        ))}
      </svg>
      <details className="cut-seq">
        <summary>{sh.placed.length} parts</summary>
        <ol className="part-legend">
          {sh.placed.map((p) => (
            <li key={p.n} value={p.n}>{p.part.label} <span className="muted mono">{fmt(p.part.length)} × {fmt(p.part.width)}{p.rotated ? ', turned' : ''}</span></li>
          ))}
        </ol>
      </details>
      {showCuts && (
        <details className="cut-seq">
          <summary>{sh.cuts.length} cuts</summary>
          <ol>{sh.cuts.map((c) => <li key={c.n}>{c.text}</li>)}</ol>
        </details>
      )}
    </figure>
  );
}

/* ---------- Right: summary, offcuts and the design parts feeding the optimizer ---------- */

export function CutlistSummary() {
  const { project, data, set } = useCutlist();
  const results = useOptimized();
  const railBlocks = useChecks().filter((check) => check.code === 'top-rail-reveal');
  const parts = useMemo(() => designParts(project, data), [project, data]);
  const [filter, setFilter] = useState('');
  const banded = optimizerParts(project, data).reduce((s, p) => s + p.band * p.length, 0);
  const cost = results.reduce((s, m) => s + m.sheets.reduce((t, sh) => t + sh.stock.price, 0), 0);
  const tax = project.settings.purchaseTax;
  const shown = parts.filter((p) => !filter || p.label.toLowerCase().includes(filter.toLowerCase()));
  const [csvMsg, setCsvMsg] = useState('');
  const downloadCsv = async () => {
    setCsvMsg('');
    const name = `${project.client?.last || project.name} - parts list.csv`.replace(/[\\/:*?"<>|]/g, '');
    const blob = new Blob([partsCsv(project, data)], { type: 'text/csv' });
    try {
      const downloads = await capability<Downloads>('downloads');
      if (downloads) await downloads.save({ filename: name, data: blob });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); }
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'declined' && code !== 'cancelled') setCsvMsg('Couldn’t save the file.');
    }
  };

  return (
    <aside className="panel">
      <div className="panel-body">
        <Section title="Job totals">
          <table className="totals">
            <tbody>
              {results.map((m) => (
                <tr key={m.material}>
                  <td>{m.material}</td>
                  <td className="num">{m.sheets.length} sheets</td>
                  <td className="num">{m.sheets.some((s) => s.stock.price) ? `$${m.sheets.reduce((t, sh) => t + sh.stock.price, 0).toFixed(2)}` : '—'}</td>
                </tr>
              ))}
              {cost > 0 && <tr><td>Sheet goods</td><td /><td className="num">${cost.toFixed(2)}</td></tr>}
              {cost > 0 && tax > 0 && <tr><td>Sales tax {+(tax * 100).toFixed(3)}%</td><td /><td className="num">${(cost * tax).toFixed(2)}</td></tr>}
              {cost > 0 && <tr className="sum"><td>Your cost</td><td /><td className="num">${(cost * (1 + tax)).toFixed(2)}</td></tr>}
            </tbody>
          </table>
          {banded > 0 && <p className="hint">Edge banding: {(banded / 12).toFixed(1)} lin ft (shelf fronts{data.extra.some((e) => e.band) ? ' and extra parts' : ''}).</p>}
          {cost === 0 && <p className="hint">Enter a price per sheet under Stock sheets to see material cost. It will feed the quote.</p>}
          <BackSheetsNote />
        </Section>

        <Section title="Usable offcuts">
          {results.every((m) => m.sheets.every((s) => s.offcuts.length === 0))
            ? <p className="hint">No offcuts over {fmt(data.options.minOffcut)}.</p>
            : (
              <ul className="offcuts">
                {results.flatMap((m) => m.sheets.flatMap((sh, i) => sh.offcuts.map((o, j) => (
                  <li key={`${m.material}${i}-${j}`}><span className="mono">{fmt(o.l)} × {fmt(o.w)}</span> <span className="muted">{m.material}, sheet {i + 1}</span></li>
                ))))}
              </ul>
            )}
        </Section>

        <Section title={`Parts from the design (${parts.length})`}>
          <input id="cl-filter" aria-label="Filter the parts" placeholder="Filter, e.g. B3 or Shelf" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <div className="table-wrap" style={{ marginTop: 6 }}>
            <table>
              <thead>
                <tr><th>Part</th><th className="num">Length</th><th className="num">Width</th><th title="Grain must run with the sheet length">Grain</th><th>Cut</th></tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} className={data.skip[p.id] ? 'skipped' : ''}>
                    <td>{p.label}<span className="note">{p.material}</span></td>
                    <td className="num">{fmt(p.length)}</td>
                    <td className="num">{fmt(p.width)}</td>
                    <td><input type="checkbox" aria-label={`Grain locked for ${p.label}`} checked={p.grain} onChange={(e) => set((d) => ({ ...d, grain: { ...d.grain, [p.id]: e.target.checked } }))} /></td>
                    <td><input type="checkbox" aria-label={`Include ${p.label}`} checked={!data.skip[p.id]} onChange={(e) => set((d) => ({ ...d, skip: { ...d.skip, [p.id]: !e.target.checked } }))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">Sizes update from the design automatically. Untick Cut for parts you already have.</p>
          <HeldBack blocks={railBlocks} what="Parts list export" />
          <button className="mini" disabled={railBlocks.length > 0} onClick={() => void downloadCsv()}>Download parts list (CSV)</button>
          <p className="hint">One line per part number with its count, sizes in decimal inches and fractions, material, grain and banding. Opens in Excel, and cutting services and panel saw software read it.</p>
          {csvMsg && <p className="warn-text">{csvMsg}</p>}
        </Section>
      </div>
    </aside>
  );
}

/** Part labels for every piece on the layouts, on standard letter label sheets. */
function LabelBar({ results }: { results: MaterialResult[] }) {
  const project = useStore((s) => s.project);
  const [format, setFormat] = useState<LabelFormat>(() => { try { const f = localStorage.getItem('cabinet-studio.labels') as LabelFormat; return f in labelFormats ? f : '8163'; } catch { return '8163'; } });
  const [start, setStart] = useState(1);
  const [msg, setMsg] = useState('');
  const f = labelFormats[format];
  const per = f.cols * f.rows;
  const labels = partLabels(results, project.client?.last || project.name);
  const sheets = Math.ceil((labels.length + start - 1) / per);
  const pick = (v: LabelFormat) => { setFormat(v); setStart(1); try { localStorage.setItem('cabinet-studio.labels', v); } catch { /* storage blocked */ } };
  const doc = () => labelDocument(labels, format, `${project.name} - part labels`, start - 1);
  const print = () => {
    setMsg('');
    // Print just the labels, from a hidden frame, so the app's own page isn't what prints
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    frame.srcdoc = doc();
    frame.onload = () => {
      try { frame.contentWindow!.focus(); frame.contentWindow!.print(); }
      catch { setMsg('This browser wouldn’t print from here. Use Download, open the file and print it.'); }
      setTimeout(() => frame.remove(), 60_000);
    };
    document.body.appendChild(frame);
  };
  const download = async () => {
    setMsg('');
    const name = `${project.name} - part labels.html`.replace(/[\\/:*?"<>|]/g, '');
    const blob = new Blob([asciiHtml(doc())], { type: 'text/html' });
    try {
      const downloads = await capability<Downloads>('downloads');
      if (downloads) await downloads.save({ filename: name, data: blob });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); }
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'declined' && code !== 'cancelled') setMsg('Couldn’t save the file.');
    }
  };
  return (
    <div className="cut-toolbar label-bar">
      <b>Part labels</b>
      <select aria-label="Label sheet" value={format} onChange={(e) => pick(e.target.value as LabelFormat)}>
        {(Object.keys(labelFormats) as LabelFormat[]).map((k) => <option key={k} value={k}>{labelFormats[k].name}</option>)}
      </select>
      <label>Start at label <input type="number" min={1} max={per} value={start} style={{ width: 56 }} onChange={(e) => setStart(Math.min(per, Math.max(1, parseInt(e.target.value, 10) || 1)))} /></label>
      <button className="primary" onClick={print}>Print {labels.length} labels</button>
      <button onClick={download}>Download</button>
      <span className="muted">{sheets} label sheet{sheets === 1 ? '' : 's'}, in cutting order, sheet and # matching the layouts. Print at 100% (Actual size), no scaling.</span>
      {msg && <span className="warn-text">{msg}</span>}
    </div>
  );
}

/**
 * Offcuts: what this job leaves that's worth keeping, saved to the shop's list; and what's on the
 * list from earlier jobs, picked to be cut first here.
 */
// Kept for when the shop has a CNC and an organized offcut rack; not shown for now.
export function OffcutRack({ results }: { results: MaterialResult[] }) {
  const { project, data, set } = useCutlist();
  const rack = useShop((s) => s.offcuts);
  const [msg, setMsg] = useState('');
  const job = project.client?.last || project.name;
  const mats = new Set(materialsOf(project, data));
  const onHand = data.onHand ?? [];
  const picked = new Set(onHand.map((o) => o.id));
  const available = Object.values(rack).filter((o) => mats.has(o.material) && (!o.usedBy || o.usedBy === job || picked.has(o.id))).sort((a, b) => a.material.localeCompare(b.material) || b.l * b.w - a.l * a.w);
  const mine = results.flatMap((m) => m.sheets.flatMap((sh, i) => sh.offcuts.map((o) => ({ ...o, material: m.material, sheet: i + 1 }))));
  // Worth a spot in the rack: a shelf or a side's worth, not a sliver
  const keepers = mine.filter((o) => Math.min(o.l, o.w) >= 6 && Math.max(o.l, o.w) >= 12);
  const usedIds = new Set(results.flatMap((m) => m.sheets.map((sh) => sh.stock.id)).filter((id) => id.startsWith('off:')).map((id) => id.slice(4)));
  const toggle = (o: StockOffcut, on: boolean) => {
    set((d) => ({ ...d, onHand: on ? [...(d.onHand ?? []), { id: o.id, material: o.material, l: o.l, w: o.w, from: o.from }] : (d.onHand ?? []).filter((x) => x.id !== o.id) }));
    void saveOffcut({ ...o, usedBy: on ? job : undefined });
  };
  const doneCutting = async () => {
    const gone = onHand.filter((o) => usedIds.has(o.id));
    if (!(await askConfirm(`Update the offcut list: add this job’s ${keepers.length} offcut${keepers.length === 1 ? '' : 's'}${gone.length ? ` and take off the ${gone.length} this job cut into` : ''}? Do this once the sheets are cut.`, 'Update the list'))) return;
    for (const o of gone) await deleteOffcut(o.id);
    for (const o of keepers) await saveOffcut({ id: uid('off'), material: o.material, thickness: 0, l: +Math.max(o.l, o.w).toFixed(3), w: +Math.min(o.l, o.w).toFixed(3), from: job, at: Date.now() });
    set((d) => ({ ...d, onHand: (d.onHand ?? []).filter((x) => !usedIds.has(x.id)) }));
    setMsg(`Offcut list updated: ${keepers.length} added${gone.length ? `, ${gone.length} used` : ''}.`);
  };
  return (
    <>
      <Section title="This job’s offcuts">
        {!mine.length ? <p className="hint">No offcuts over {fmt(data.options.minOffcut)}.</p> : (
          <ul className="offcuts">
            {mine.map((o, j) => <li key={j}><span className="mono">{fmt(Math.max(o.l, o.w))} × {fmt(Math.min(o.l, o.w))}</span> <span className="muted">{o.material}, sheet {o.sheet}</span></li>)}
          </ul>
        )}
        {(keepers.length > 0 || usedIds.size > 0) && <button className="mini" onClick={() => void doneCutting()}>Done cutting: update the offcut list</button>}
        {msg && <p className="hint">{msg}</p>}
      </Section>
      <Section title={`Offcuts on hand${available.length ? ` (${available.length})` : ''}`}>
        {!available.length ? <p className="hint">None in this job’s materials. After cutting a job, “Done cutting” keeps its pieces 6" × 12" and bigger here for later jobs.</p> : (
          <>
            <p className="hint">Tick the ones to cut first on this job. They show on the layouts as “Offcut from …”.</p>
            <ul className="offcuts rack">
              {available.map((o) => (
                <li key={o.id}>
                  <label><input type="checkbox" checked={picked.has(o.id)} onChange={(e) => toggle(o, e.target.checked)} /> <span className="mono">{fmt(o.l)} × {fmt(o.w)}</span> <span className="muted">{o.material}, from {o.from}</span></label>
                  <button className="mini danger" aria-label={`Remove the ${fmt(o.l)} by ${fmt(o.w)} offcut from the list`} onClick={async () => { if (await askConfirm('Take this offcut off the list (used or thrown out)?', 'Remove')) { set((d) => ({ ...d, onHand: (d.onHand ?? []).filter((x) => x.id !== o.id) })); void deleteOffcut(o.id); } }}>×</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </>
  );
}

/** The CNC itself: which controller the G-code is written for, the tool library and how outlines are cut. Shared by every job. */
function MachinePanel() {
  const cam = useCam();
  const put = (patch: Partial<CamSettings>) => void saveMachine({ ...cam, ...patch });
  const putTool = (slot: number, patch: Partial<Tool>) => put({ tools: cam.tools.map((t) => (t.slot === slot ? { ...t, ...patch } : t)) });
  const jobs: Record<ToolJob, string> = { profile: 'Outlines', pocket: 'Dados & rabbets', drill: 'Shelf pin holes' };
  const free = Array.from({ length: 12 }, (_, i) => i + 1).find((n) => !cam.tools.some((t) => t.slot === n));
  const ipm = (v: number) => `${Math.round(v * 25.4).toLocaleString('en-US')} mm/min`;
  return (
    <Section title="Machine (every job)">
      <Field label="Controller (G-code written for)" htmlFor="cam-post">
        <select id="cam-post" value={cam.post} onChange={(e) => put({ post: e.target.value as PostId })}>
          {Object.values(posts).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <p className="hint">{posts[cam.post].note}</p>
      <div className="grid2">
        <Field label="Safe height" htmlFor="cam-safe"><LengthInput id="cam-safe" value={cam.safeZ} onChange={(v) => put({ safeZ: v ?? 0.4 })} /></Field>
        <Field label="Onion skin (mm)" htmlFor="cam-skin"><MmInput id="cam-skin" value={cam.skin} onChange={(v) => put({ skin: v })} /></Field>
        <Field label="Ramp in over" htmlFor="cam-ramp"><LengthInput id="cam-ramp" value={cam.ramp} onChange={(v) => put({ ramp: v ?? 0 })} /></Field>
      </div>
      <div className="grid2">
        <Field label="Cutting area, length (X)" htmlFor="cam-bedx"><LengthInput id="cam-bedx" value={cam.bed?.x ?? null} allowAuto placeholder="not set" onChange={(v) => put({ bed: v == null ? undefined : { x: v, y: cam.bed?.y ?? 49 } })} /></Field>
        <Field label="Cutting area, width (Y)" htmlFor="cam-bedy"><LengthInput id="cam-bedy" value={cam.bed?.y ?? null} allowAuto placeholder="not set" onChange={(v) => put({ bed: v == null ? undefined : { x: cam.bed?.x ?? 97, y: v } })} /></Field>
      </div>
      <div className="checks"><label><input type="checkbox" checked={cam.climb} onChange={(e) => put({ climb: e.target.checked })} /> Climb cut the outlines</label></div>
      <p className="hint">Outlines are cut down to the onion skin first, smallest parts first, then a last pass cuts the skin through in the same order, so small parts hold on the vacuum until the end.</p>
      <h4 className="sub">Tool library</h4>
      {cam.tools.map((t) => (
        <div key={t.slot} className="stock-row">
          <div className="sr-head">
            <strong>T{t.slot}</strong>
            <input aria-label={`Tool ${t.slot} name`} value={t.name} onChange={(e) => putTool(t.slot, { name: e.target.value })} />
            <button className="icon-btn" aria-label={`Remove tool ${t.slot}`} onClick={() => put({ tools: cam.tools.filter((x) => x.slot !== t.slot) })}>×</button>
          </div>
          <div className="grid2">
            <Field label="Used for" htmlFor={`t-job-${t.slot}`}>
              <select id={`t-job-${t.slot}`} value={t.job} onChange={(e) => putTool(t.slot, { job: e.target.value as ToolJob })}>
                {(Object.keys(jobs) as ToolJob[]).map((k) => <option key={k} value={k}>{jobs[k]}</option>)}
              </select>
            </Field>
            <Field label="Pocket (T)" htmlFor={`t-slot-${t.slot}`}>
              <select id={`t-slot-${t.slot}`} value={t.slot} onChange={(e) => { const n = +e.target.value; if (!cam.tools.some((x) => x.slot === n)) putTool(t.slot, { slot: n }); }}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n} disabled={n !== t.slot && cam.tools.some((x) => x.slot === n)}>{n}</option>)}
              </select>
            </Field>
            <Field label="Diameter" htmlFor={`t-dia-${t.slot}`}><LengthInput id={`t-dia-${t.slot}`} value={t.dia} onChange={(v) => putTool(t.slot, { dia: v ?? t.dia })} /></Field>
            <Field label="Spindle (rpm)" htmlFor={`t-rpm-${t.slot}`}><input id={`t-rpm-${t.slot}`} inputMode="numeric" value={t.rpm} onChange={(e) => putTool(t.slot, { rpm: parseInt(e.target.value, 10) || 0 })} /></Field>
            <Field label="Feed (in/min)" htmlFor={`t-feed-${t.slot}`} hint={ipm(t.feed)}><input id={`t-feed-${t.slot}`} inputMode="decimal" value={t.feed} onChange={(e) => putTool(t.slot, { feed: parseFloat(e.target.value) || 0 })} /></Field>
            <Field label="Plunge (in/min)" htmlFor={`t-plg-${t.slot}`} hint={ipm(t.plunge)}><input id={`t-plg-${t.slot}`} inputMode="decimal" value={t.plunge} onChange={(e) => putTool(t.slot, { plunge: parseFloat(e.target.value) || 0 })} /></Field>
            {t.job !== 'drill' && <Field label="Deepest pass" htmlFor={`t-step-${t.slot}`}><LengthInput id={`t-step-${t.slot}`} value={t.stepdown} onChange={(v) => putTool(t.slot, { stepdown: v ?? t.stepdown })} /></Field>}
          </div>
        </div>
      ))}
      <div className="order-actions">
        {free && <button className="mini" onClick={() => put({ tools: [...cam.tools, { slot: free, name: 'New tool', dia: 0.25, job: 'pocket', rpm: 18000, feed: 200, plunge: 60, stepdown: 0.25, stepover: 0.45 }] })}>Add a tool</button>}
        <button className="mini" onClick={() => put({ tools: defaultTools })}>Starting tools</button>
      </div>
      <p className="hint">Feeds and speeds are starting points: set them from the bit maker's chart and what your machine likes. The first program on a new machine should be run in its own simulation, then as an air cut with Z raised.</p>
    </Section>
  );
}

/** A small depth typed in millimetres (too fine for sixteenths): kept in inches like every other size. */
function MmInput({ id, value, onChange }: { id: string; value: number; onChange: (inches: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? String(Math.round(value * 25.4 * 10) / 10);
  return <input id={id} inputMode="decimal" value={shown} onChange={(e) => setText(e.target.value)} onBlur={() => { const v = parseFloat(shown); if (Number.isFinite(v) && v >= 0) onChange(v / 25.4); setText(null); }} />;
}
