// Getting a presentation ready (Rendering tab): which design alternatives and optional upgrades to
// show, which pictures, what to include, notes for the customer. Then present it full screen, or
// download it as a document to print or send. Customer-facing only: checked before it leaves.
import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { altTabs, clientAltIds } from '../model/alternatives';
import { optionPrices } from '../model/proposal';
import { renderOf } from '../model/rendering';
import { AI_LABEL, presentablePictures, sourceOf } from '../model/renderLook';
import { customerFindings, externalRefs, findingsText, imageMetadata } from '../model/customerSafe';
import { askConfirm } from './Confirm';
import { watermark } from './Portal';
import { logPresentation, markReviewed, newPlan, packageHtml, presentationData, presentationPictures, privateFields, shownRecord, type PresentationPlan } from '../model/presentation';
import { COMPANY } from '../model/client';
import { drawingCss } from '../drawings/draw';
import { presentationDrawings } from '../drawings/presentationDrawings';
import { blobToDataUrl, shrinkImage, urlBlob } from '../runtime';
import { downloadText } from '../shop/shop';
import { Section } from './fields';

export const planOf = (p: ReturnType<typeof useStore.getState>['project']): PresentationPlan => p.presentation ?? newPlan(p);

export function PresentationPlanPanel() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const plan = planOf(project);
  const put = (patch: Partial<PresentationPlan>) => commit((p) => ({ ...p, presentation: { ...planOf(p), ...patch, updatedAt: Date.now() } }));
  const tabs = altTabs(project);
  const opts = useMemo(() => optionPrices(project), [project]);
  const { pictures: presentable, held } = presentablePictures(renderOf(project).images.filter((i) => i.kind === 'rendering'));
  // Pictures of an earlier version of a design are held back (never shown to the customer), and said
  const { withheld, chosen } = useMemo(() => presentationPictures(project, plan), [project, plan]);
  const pictures = presentable.filter((i) => !withheld.some((w) => w.id === i.id));
  const [msg, setMsg] = useState('');
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const cleared = clientAltIds(project);
  const present = () => {
    if (!presentationData(project, plan).alternatives.length) { setMsg('Clear at least one design alternative for the client first.'); return; }
    commit((p) => { const d = presentationData(p, plan); return logPresentation(p, { how: 'in person', altIds: d.alternatives.map((a) => a.id), optionNames: plan.optionNames ?? opts.map((o) => o.label), pictures: (plan.pictureIds.length || pictures.length), ai: pictures.filter((x) => sourceOf(x) === 'ai').length, threeD: true, ...shownRecord(d) }); });
    useStore.getState().setPresent(true);
  };
  const download = async (how: 'file' | 'print' = 'file') => {
    setMsg('Putting it together…');
    try {
      const d = presentationData(project, plan);
      const bad = privateFields(d);
      if (bad.length) { setMsg(`Held back: it would have shown ${bad.join(', ')}.`); return; }
      if (!d.alternatives.length) { setMsg('Clear at least one design alternative for the client first.'); return; }
      // Every picture embedded, re-drawn so it carries no metadata (camera, software, location); AI ones marked on the picture itself
      const images: Record<string, string> = {};
      const embed = async (id: string, url: string, edge: number, ai = false) => {
        if (images[id]) return;
        try { const b = await shrinkImage(await urlBlob(url), edge, 0.85); images[id] = await blobToDataUrl(ai ? await watermark(b, `${AI_LABEL}: may differ from the engineered design`) : b); } catch { /* left out: the package says nothing it can't show */ }
      };
      for (const a of d.alternatives) for (const x of a.pictures) await embed(x.id, x.url, 1800, !!x.label);
      for (const pr of d.pairs) for (const x of pr.byAlt) await embed(x.id, x.url, 1200);
      for (const l of d.lighting) for (const x of l.byMood) await embed(x.id, x.url, 1200);
      const elevations = plan.show.elevations ? presentationDrawings(project, d) : [];
      const html = packageHtml(d, { images, elevations, show: plan.show, shop: COMPANY, drawingCss });
      // Checked as it will be read: no links out (it has to work offline), no picture metadata, nothing internal in the words
      const ext = externalRefs(html);
      if (ext.length) { setMsg(`Held back: it would depend on ${ext.length} thing${ext.length === 1 ? '' : 's'} online (${ext[0].slice(0, 60)}).`); return; }
      const meta = Object.values(images).flatMap(imageMetadata);
      if (meta.length) { setMsg(`Held back: a picture still carries ${meta[0]} metadata.`); return; }
      const found = customerFindings(html);
      if (found.length && !(await askConfirm(`This reads like something internal:\n${findingsText(found)}\n\nFix the notes or names it comes from, or download anyway if it’s meant for the client.`, 'Download anyway'))) { setMsg('Not downloaded: fix what it found, then download again.'); return; }
      // The same package, printed: the browser's print window, where "Save as PDF" makes the PDF
      if (how === 'print') { const r = await printHtml(html); setMsg(r); if (/print window/.test(r)) commit((p) => logPresentation(p, { how: 'package', altIds: d.alternatives.map((a) => a.id), optionNames: d.options.map((o) => o.label), pictures: Object.keys(images).length, ai: d.alternatives.flatMap((a) => a.pictures).filter((x) => x.label).length, threeD: false, ...shownRecord(d) })); return; }
      const ok = await downloadText(`${plan.title}.html`, html, 'text/html');
      if (ok) commit((p) => logPresentation(p, { how: 'package', altIds: d.alternatives.map((a) => a.id), optionNames: d.options.map((o) => o.label), pictures: Object.keys(images).length, ai: d.alternatives.flatMap((a) => a.pictures).filter((x) => x.label).length, threeD: false, ...shownRecord(d) }));
      setMsg(ok ? 'Saved: open it in a browser to look it over, print it to PDF, or send it.' : 'It wasn’t saved.');
    } catch (e) { setMsg((e as Error).message); }
  };
  const s = plan.show;
  return (
    <Section title="Presentation">
      <label>Title <input value={plan.title} onChange={(e) => put({ title: e.target.value })} /></label>
      {tabs.length > 1 && (
        <fieldset className="checks"><legend className="hint">Design alternatives cleared for the client (the rest stay internal: never presented, downloaded or put on their page)</legend>
          {tabs.map((t) => <label key={t.id}><input type="checkbox" checked={cleared.includes(t.id)} onChange={() => commit((p) => ({ ...p, clientAlts: toggle(clientAltIds(p), t.id) }))} /> {t.name}{cleared.includes(t.id) ? '' : <span className="muted"> · internal</span>}</label>)}
        </fieldset>
      )}
      {opts.length > 0 && (
        <fieldset className="checks"><legend className="hint">Optional upgrades offered</legend>
          {opts.map((o) => <label key={o.id}><input type="checkbox" checked={!plan.optionNames || plan.optionNames.includes(o.label)} onChange={() => put({ optionNames: toggle(plan.optionNames ?? opts.map((x) => x.label), o.label) })} /> {o.label}</label>)}
        </fieldset>
      )}
      {pictures.length > 0 && (
        <fieldset className="checks"><legend className="hint">Pictures</legend>
          {pictures.map((i) => <label key={i.id}><input type="checkbox" checked={!plan.pictureIds.length || plan.pictureIds.includes(i.id)} onChange={() => put({ pictureIds: toggle(plan.pictureIds.length ? plan.pictureIds : pictures.map((x) => x.id), i.id) })} /> {i.note || i.name}{i.altName ? ` (${i.altName})` : ''}{i.label ? ' · AI-enhanced, labelled' : ''}</label>)}
        </fieldset>
      )}
      {held.length > 0 && <p className="hint">{held.length} AI picture{held.length === 1 ? '' : 's'} held back: {held[0].why}</p>}
      {withheld.length > 0 && (
        <div className="warn"><p style={{ margin: 0 }}>Not shown to the customer:</p>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{withheld.map((w) => <li key={w.id}>{w.name} ({w.why}){w.unverified && <> <button className="mini" onClick={() => commit((p) => markReviewed(p, w.id))} title="You've looked at it and it shows the design as it is now: it's marked current and checked from here on">Checked: it matches the design</button></>}</li>)}</ul>
        </div>
      )}
      {chosen.some((i) => sourceOf(i) === 'model') && (
        <label>Cover picture <select value={plan.coverId ?? ''} onChange={(e) => put({ coverId: e.target.value || undefined })}>
          <option value="">The first model rendering</option>
          {chosen.map((i) => <option key={i.id} value={i.id}>{i.note || i.name}{i.altName ? ` (${i.altName})` : ''}{sourceOf(i) === 'ai' ? ' · AI-enhanced, labelled' : ''}</option>)}
        </select></label>
      )}
      <fieldset className="checks"><legend className="hint">Include</legend>
        {(['pictures', 'compare', 'scope', 'materials', 'pricing', 'options', 'elevations'] as const).map((k) => <label key={k}><input type="checkbox" checked={s[k]} onChange={() => put({ show: { ...s, [k]: !s[k] } })} /> {({ pictures: 'Pictures', compare: 'Side-by-side comparison', scope: 'What’s included', materials: 'Materials and finishes', pricing: 'Prices', options: 'Optional upgrades', elevations: 'Elevations' })[k]}</label>)}
      </fieldset>
      <label>Notes for the customer <textarea rows={4} value={plan.notes} placeholder="What we heard, what this design does, next steps…" onChange={(e) => put({ notes: e.target.value })} /></label>
      <div className="order-actions">
        <button className="primary" onClick={present}>Present</button>
        <button onClick={() => void download()}>Download presentation</button>
        <button onClick={() => void download('print')} title="Opens the print window: choose Save as PDF for a PDF">Print or save as PDF</button>
      </div>
      {msg && <p className="hint">{msg}</p>}
      <p className="hint">Only what the customer sees: prices, scope, materials and pictures. Never costs, margins, hours or shop details.</p>
    </Section>
  );
}

/** Print a document from a hidden frame (the browser's print window, where Save as PDF makes the PDF). */
async function printHtml(html: string): Promise<string> {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(f);
  try {
    await new Promise<void>((ok) => { f.onload = () => ok(); f.srcdoc = html; });
    const w = f.contentWindow;
    if (!w) throw new Error('no frame');
    await Promise.all(Array.from(w.document.images).map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; }))));
    w.focus(); w.print();
    return 'Opened the print window: choose “Save as PDF” as the printer for a PDF, or print it.';
  } catch {
    return 'This browser didn’t open the print window from here: use Download presentation, open the file and print it (Save as PDF).';
  } finally { setTimeout(() => f.remove(), 60_000); }
}
