// Getting a presentation ready (Rendering tab): which design alternatives and optional upgrades to
// show, which pictures, what to include, notes for the customer. Then present it full screen, or
// download it as a document to print or send. Customer-facing only: checked before it leaves.
import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { altTabs } from '../model/alternatives';
import { optionPrices } from '../model/proposal';
import { renderOf } from '../model/rendering';
import { presentablePictures, sourceOf } from '../model/renderLook';
import { logPresentation, newPlan, packageHtml, presentationData, privateFields, withAlt, type PresentationPlan } from '../model/presentation';
import { COMPANY } from '../model/client';
import { wallElevation } from '../drawings/views';
import { drawingCss } from '../drawings/draw';
import { wallNames, wallOrder } from '../model/layout';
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
  const { pictures, held } = presentablePictures(renderOf(project).images.filter((i) => i.kind === 'rendering'));
  const [msg, setMsg] = useState('');
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const present = () => {
    commit((p) => logPresentation(p, { how: 'in person', altIds: plan.altIds.length ? plan.altIds : tabs.map((t) => t.id), optionNames: plan.optionNames ?? opts.map((o) => o.label), pictures: (plan.pictureIds.length || pictures.length), ai: pictures.filter((x) => sourceOf(x) === 'ai').length, threeD: true }));
    useStore.getState().setPresent(true);
  };
  const download = async () => {
    setMsg('Putting it together…');
    try {
      const d = presentationData(project, plan);
      const bad = privateFields(d);
      if (bad.length) { setMsg(`Held back: it would have shown ${bad.join(', ')}.`); return; }
      const images: Record<string, string> = {};
      for (const a of d.alternatives) for (const x of a.pictures) if (!images[x.id]) { try { images[x.id] = await blobToDataUrl(await shrinkImage(await urlBlob(x.url), 1800, 0.85)); } catch { /* left out */ } }
      // Pairs and lighting pictures: embedded too
      const embed = async (url: string) => { try { return await blobToDataUrl(await shrinkImage(await urlBlob(url), 1200, 0.82)); } catch { return url; } };
      for (const pr of d.pairs) for (const x of pr.byAlt) x.url = await embed(x.url);
      for (const l of d.lighting) for (const x of l.byMood) x.url = await embed(x.url);
      const elevations = plan.show.elevations ? d.alternatives.flatMap((a) => {
        const q = withAlt(project, a.id);
        return wallOrder.filter((w) => q.cabinets.some((c) => c.wall === w)).map((w) => ({ name: `${d.alternatives.length > 1 ? `${a.name}: ` : ''}${wallNames[w]}`, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 6" width="100%" class="dwg" font-family="Helvetica, Arial, sans-serif">${wallElevation(q, w, { x: 0.2, y: 0.2, w: 9.6, h: 5.6 }, 'customer').svg}</svg>` }));
      }) : [];
      const html = packageHtml(d, { images, elevations, show: plan.show, shop: COMPANY, drawingCss });
      const ok = await downloadText(`${plan.title}.html`, html, 'text/html');
      if (ok) commit((p) => logPresentation(p, { how: 'package', altIds: d.alternatives.map((a) => a.id), optionNames: d.options.map((o) => o.label), pictures: Object.keys(images).length, ai: d.alternatives.flatMap((a) => a.pictures).filter((x) => x.label).length, threeD: false }));
      setMsg(ok ? 'Saved: open it in a browser to look it over, print it to PDF, or send it.' : 'It wasn’t saved.');
    } catch (e) { setMsg((e as Error).message); }
  };
  const s = plan.show;
  return (
    <Section title="Presentation">
      <label>Title <input value={plan.title} onChange={(e) => put({ title: e.target.value })} /></label>
      {tabs.length > 1 && (
        <fieldset className="checks"><legend className="hint">Design alternatives</legend>
          {tabs.map((t) => <label key={t.id}><input type="checkbox" checked={!plan.altIds.length || plan.altIds.includes(t.id)} onChange={() => put({ altIds: toggle(plan.altIds.length ? plan.altIds : tabs.map((x) => x.id), t.id) })} /> {t.name}</label>)}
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
      <fieldset className="checks"><legend className="hint">Include</legend>
        {(['pictures', 'compare', 'scope', 'materials', 'pricing', 'options', 'elevations'] as const).map((k) => <label key={k}><input type="checkbox" checked={s[k]} onChange={() => put({ show: { ...s, [k]: !s[k] } })} /> {({ pictures: 'Pictures', compare: 'Side-by-side comparison', scope: 'What’s included', materials: 'Materials and finishes', pricing: 'Prices', options: 'Optional upgrades', elevations: 'Elevations' })[k]}</label>)}
      </fieldset>
      <label>Notes for the customer <textarea rows={4} value={plan.notes} placeholder="What we heard, what this design does, next steps…" onChange={(e) => put({ notes: e.target.value })} /></label>
      <div className="order-actions">
        <button className="primary" onClick={present}>Present</button>
        <button onClick={() => void download()}>Download presentation</button>
      </div>
      {msg && <p className="hint">{msg}</p>}
      <p className="hint">Only what the customer sees: prices, scope, materials and pictures. Never costs, margins, hours or shop details.</p>
    </Section>
  );
}
