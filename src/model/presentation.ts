// Presenting a project to the customer: the owner picks what to show (which design alternatives,
// which optional upgrades, which pictures, which comparisons) and adds notes in the customer's terms.
// From that: each alternative's price as the proposal would have it (its own estimating choices), its
// scope and materials, its pictures, side-by-side comparisons (finishes, hardware, lighting), the
// optional upgrades with their prices, and a downloadable package. Only what a customer sees: no
// costs, margins, labor standards, hours or manufacturing detail; checked before anything leaves.
// Each presentation is logged on the job (what was shown, and how), for the sales record.
import type { Project } from './types';
import { activeAltId, altTabs, switchAlt } from './alternatives';
import { quoteTotals, proposalTitle, clientOf, clientName } from './client';
import { materialsOf, optionPrices, proposalSummary, type ProposalArea, type ProposalOption } from './proposal';
import { pullFinishes, pullStyles } from './pulls';
import { renderOf, type RenderImage } from './rendering';
import { AI_DISCLAIMER, AI_LABEL, presentablePictures, sourceOf } from './renderLook';
import { uid } from './defaults';
import { lightingParts } from './cabinetLighting';

export interface PresentationPlan {
  id: string;
  title: string;
  /** Alternatives to show, in order (all when empty). */
  altIds: string[];
  /** Optional upgrades offered, by name (all when unset). */
  optionNames?: string[];
  /** Pictures to show, in order (all presentable ones when empty). */
  pictureIds: string[];
  /** What to include. */
  show: { pictures: boolean; compare: boolean; scope: boolean; materials: boolean; pricing: boolean; options: boolean; elevations: boolean };
  /** In the customer's terms: what we heard, what's included, next steps. */
  notes: string;
  updatedAt: number;
}
export const newPlan = (p: Project): PresentationPlan => ({ id: uid('pres'), title: proposalTitle(p).replace(/Proposal$/, 'Design Presentation'), altIds: [], pictureIds: [], show: { pictures: true, compare: true, scope: true, materials: true, pricing: true, options: true, elevations: true }, notes: '', updatedAt: Date.now() });

export interface AltView {
  id: string; name: string;
  price: number; deposit: number;
  areas: ProposalArea[];
  materials: { label: string; value: string }[];
  /** For comparing: finish, doors, hardware, top, lighting, said plainly. */
  compare: Record<'Finish' | 'Doors' | 'Hardware' | 'Tops' | 'Lighting', string>;
  pictures: { id: string; name: string; url: string; shotId?: string; mood?: string; label?: string; disclaimer?: string }[];
}
export interface CustomerPresentation {
  title: string; client: string; date: string;
  alternatives: AltView[];
  /** Pictures of the same view in each alternative, side by side. */
  pairs: { shot: string; byAlt: { altId: string; url: string; name: string }[] }[];
  /** The same view by day, in the evening and at golden hour. */
  lighting: { shot: string; byMood: { mood: string; url: string }[] }[];
  options: ProposalOption[];
  notes: string;
  disclaimers: string[];
}

const pictureOf = (i: RenderImage & { label?: string; disclaimer?: string }) => ({ id: i.id, name: i.note?.trim() || i.name, url: i.url, ...(i.shotId ? { shotId: i.shotId } : {}), ...(i.mood ? { mood: i.mood } : {}), ...(i.label ? { label: i.label, disclaimer: i.disclaimer } : {}) });

/** The job with an alternative on screen (or as it is, for the one already on screen). */
export const withAlt = (p: Project, id: string): Project => (id === activeAltId(p) ? p : switchAlt(p, id));

function compareOf(p: Project): AltView['compare'] {
  const mats = materialsOf(p);
  const get = (re: RegExp) => mats.find((m) => re.test(m.label))?.value ?? '';
  const s = p.settings;
  const hw = s.pulls === 'finger' ? 'Integrated finger pulls' : `${pullFinishes.find((f) => f.v === (s.pullFinish ?? 'nickel'))?.label ?? 'Satin nickel'}, ${(pullStyles.find((x) => x.v === (s.pulls ?? 'standard'))?.label ?? '').toLowerCase()}`;
  const fx = lightingParts(p).fixtures.length;
  const lit = fx ? `Lighting built into the cabinets (${p.cabLighting?.kelvin ?? 3000} K, warm white)` : 'No cabinet lighting';
  return { Finish: get(/^Finish/), Doors: get(/Doors|Drawer fronts/), Hardware: hw, Tops: get(/^Tops/) || 'By others', Lighting: lit };
}

/** What the customer sees, from the plan. */
export function presentationData(p: Project, plan: PresentationPlan, today = new Date()): CustomerPresentation {
  const tabs = altTabs(p);
  const ids = (plan.altIds.length ? plan.altIds : tabs.map((t) => t.id)).filter((id) => tabs.some((t) => t.id === id));
  const r = renderOf(p);
  const { pictures } = presentablePictures(r.images.filter((i) => i.kind === 'rendering'));
  const chosen = plan.pictureIds.length ? plan.pictureIds.map((id) => pictures.find((x) => x.id === id)).filter((x): x is NonNullable<typeof x> => !!x) : pictures;
  const alternatives: AltView[] = ids.map((id) => {
    const q = withAlt(p, id);
    const t = tabs.find((x) => x.id === id)!;
    const { total, deposit } = quoteTotals(q);
    const sum = proposalSummary(q);
    // An alternative's pictures: those rendered for it; with one design, every chosen picture
    const own = chosen.filter((i) => (i.altId ? i.altId === id : ids.length === 1 || id === activeAltId(p)));
    return { id, name: t.name, price: total, deposit, areas: sum.areas, materials: materialsOf(q), compare: compareOf(q), pictures: own.map(pictureOf) };
  });
  const byShot = new Map<string, { altId: string; url: string; name: string }[]>();
  for (const i of chosen) if (i.shotId && i.altId && ids.includes(i.altId)) byShot.set(i.shotId, [...(byShot.get(i.shotId) ?? []), { altId: i.altId, url: i.url, name: i.altName ?? '' }]);
  const pairs = [...byShot.entries()].filter(([, v]) => new Set(v.map((x) => x.altId)).size > 1).map(([shot, v]) => ({ shot: r.shots?.find((s) => s.id === shot)?.name ?? 'View', byAlt: v }));
  const byMood = new Map<string, { mood: string; url: string }[]>();
  for (const i of chosen) if (i.shotId && i.mood && !i.altId) byMood.set(i.shotId, [...(byMood.get(i.shotId) ?? []), { mood: i.mood, url: i.url }]);
  const lighting = [...byMood.entries()].filter(([, v]) => new Set(v.map((x) => x.mood)).size > 1).map(([shot, v]) => ({ shot: r.shots?.find((s) => s.id === shot)?.name ?? 'View', byMood: v }));
  const options = optionPrices(p).filter((o) => !plan.optionNames || plan.optionNames.includes(o.label));
  const disclaimers = [
    'Prices are for the design shown and are good for 30 days. Final sizes come from the shop drawings you approve.',
    ...(chosen.some((i) => sourceOf(i) === 'ai') ? [`${AI_LABEL}: ${AI_DISCLAIMER}`] : []),
  ];
  return { title: plan.title, client: clientName(clientOf(p)), date: today.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), alternatives, pairs, lighting, options, notes: plan.notes, disclaimers };
}

/**
 * What must never reach a customer: costs, margins, markup, labor standards and hours, rates, overhead,
 * profit, manufacturing detail. Returns the offending paths (empty = safe).
 */
const PRIVATE = /^(cost|costs|materialsCost|margin|markup|labor|laborHours|hours|estHours|rate|rates|overhead|profit|wage|standards|shopHours|installHours|cutlist|parts|toolpath|gcode|sheets|bf|boardFeet|supplier|eagle|order)$/i;
export function privateFields(o: unknown, path = ''): string[] {
  if (Array.isArray(o)) return o.flatMap((x, i) => privateFields(x, `${path}[${i}]`));
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => [...(PRIVATE.test(k) ? [`${path}.${k}`] : []), ...privateFields(v, `${path}.${k}`)]);
  return [];
}

const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The presentation as one document to download, print or send: cover, pictures (AI ones labelled),
 * comparisons, each alternative's scope, materials and price, optional upgrades, elevations (SVG given),
 * notes and the fine print. Pictures are embedded (data URLs given in `images` by id), so it stands alone.
 */
export function packageHtml(d: CustomerPresentation, opts: { images: Record<string, string>; elevations?: { name: string; svg: string }[]; show: PresentationPlan['show']; shop: string[]; /** The drawings' own styles, for the elevations. */ drawingCss?: string }): string {
  const img = (id: string, alt: string, label?: string) => (opts.images[id] ? `<figure><img src="${opts.images[id]}" alt="${esc(alt)}">${label ? `<figcaption class="ai">${esc(label)}: may differ from the engineered design.</figcaption>` : `<figcaption>${esc(alt)}</figcaption>`}</figure>` : '');
  const rows = (list: { label: string; value: string }[]) => `<table>${list.map((m) => `<tr><th>${esc(m.label)}</th><td>${esc(m.value)}</td></tr>`).join('')}</table>`;
  const keys = ['Finish', 'Doors', 'Hardware', 'Tops', 'Lighting'] as const;
  const body = [
    `<section class="cover"><p class="shop">${opts.shop.map(esc).join('<br>')}</p><h1>${esc(d.title)}</h1><p>Prepared for ${esc(d.client || 'you')} · ${esc(d.date)}</p>${d.notes.trim() ? `<div class="notes">${d.notes.trim().split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join('')}</div>` : ''}</section>`,
    opts.show.pictures && d.alternatives.some((a) => a.pictures.length) ? `<section><h2>The design</h2><div class="pics">${d.alternatives.flatMap((a) => a.pictures.map((x) => img(x.id, d.alternatives.length > 1 ? `${a.name}: ${x.name}` : x.name, x.label))).join('')}</div></section>` : '',
    opts.show.compare && d.alternatives.length > 1 ? `<section><h2>Side by side</h2><table class="cmp"><tr><th></th>${d.alternatives.map((a) => `<th>${esc(a.name)}</th>`).join('')}</tr>${keys.map((k) => `<tr><th>${k}</th>${d.alternatives.map((a) => `<td>${esc(a.compare[k] || '—')}</td>`).join('')}</tr>`).join('')}${opts.show.pricing ? `<tr><th>Price</th>${d.alternatives.map((a) => `<td><b>${money(a.price)}</b></td>`).join('')}</tr>` : ''}</table>${d.pairs.map((pr) => `<h3>${esc(pr.shot)}</h3><div class="pair">${pr.byAlt.map((x) => `<figure><img src="${esc(x.url)}" alt=""><figcaption>${esc(x.name)}</figcaption></figure>`).join('')}</div>`).join('')}</section>` : '',
    opts.show.compare && d.lighting.length ? `<section><h2>Day and evening</h2>${d.lighting.map((l) => `<h3>${esc(l.shot)}</h3><div class="pair">${l.byMood.map((x) => `<figure><img src="${esc(x.url)}" alt=""><figcaption>${esc(x.mood === 'day' ? 'Daylight' : x.mood === 'golden' ? 'Late afternoon' : 'Evening, lights on')}</figcaption></figure>`).join('')}</div>`).join('')}</section>` : '',
    ...d.alternatives.map((a) => `<section><h2>${esc(d.alternatives.length > 1 ? a.name : 'What’s included')}</h2>${opts.show.scope ? a.areas.map((ar) => `<h3>${esc(ar.title)}</h3><ul>${ar.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('') : ''}${opts.show.materials ? `<h3>Materials and finishes</h3>${rows(a.materials)}` : ''}${opts.show.pricing ? `<p class="price">Price: <b>${money(a.price)}</b> · deposit ${money(a.deposit)}</p>` : ''}</section>`),
    opts.show.options && d.options.length ? `<section><h2>Optional upgrades</h2><table>${d.options.map((o) => `<tr><th>${esc(o.label)}${o.items.length ? `<br><span class="muted">${esc(o.items.join('; '))}</span>` : ''}</th><td>${opts.show.pricing ? `add ${money(o.price)}` : ''}</td></tr>`).join('')}</table></section>` : '',
    opts.show.elevations && opts.elevations?.length ? `<section><h2>Elevations</h2>${opts.elevations.map((e) => `<figure class="elev">${e.svg}<figcaption>${esc(e.name)}</figcaption></figure>`).join('')}<p class="muted">For the look and layout; exact sizes come with the shop drawings you approve after signing.</p></section>` : '',
    `<section class="fine">${d.disclaimers.map((x) => `<p>${esc(x)}</p>`).join('')}</section>`,
  ].join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.title)}</title><style>
body{font:15px/1.5 Georgia,'Times New Roman',serif;color:#22201c;max-width:900px;margin:0 auto;padding:24px 18px;background:#fff}
h1{font-size:34px;margin:12px 0 6px}h2{font-size:24px;border-bottom:1px solid #d8d2c6;padding-bottom:4px;margin-top:36px}h3{font-size:17px;margin:18px 0 6px}
.cover{text-align:center;padding:40px 0}.shop{font:13px/1.5 -apple-system,system-ui,sans-serif;color:#6b6457}.notes{text-align:left;margin:22px auto;max-width:640px}
figure{margin:0 0 14px}img{width:100%;border-radius:6px;display:block}figcaption{font:12.5px/1.4 -apple-system,system-ui,sans-serif;color:#6b6457;margin-top:4px}figcaption.ai{color:#6b4a12;background:#fdf3df;border:1px solid #ecd3a0;border-radius:5px;padding:4px 6px}
.pics{display:grid;gap:12px}.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}
table{width:100%;border-collapse:collapse;font:14px/1.45 -apple-system,system-ui,sans-serif}th,td{text-align:left;vertical-align:top;padding:6px 8px;border-bottom:1px solid #ece7dd}th{width:30%;color:#4a4439;font-weight:600}
.cmp th{width:auto}.price{font-size:18px;margin-top:14px}.muted{color:#6b6457;font-weight:400;font-size:12.5px}.fine{font-size:12.5px;color:#6b6457;margin-top:40px}
.elev svg{width:100%;height:auto;background:#fff}
${opts.drawingCss ?? ''}
@media print{section{break-inside:avoid-page}h2{break-after:avoid}body{padding:0}}
</style></head><body>${body}</body></html>`;
}

/* ---------- The sales record ---------- */

export interface PresentationLog { at: number; how: 'in person' | 'package' | 'portal'; altIds: string[]; optionNames: string[]; pictures: number; ai: number; threeD: boolean }
/** Note on the job what was presented and how. */
export function logPresentation(p: Project, entry: Omit<PresentationLog, 'at'>, at = Date.now()): Project {
  return { ...p, presentations: [...(p.presentations ?? []), { ...entry, at }].slice(-50) };
}
/** For the job's summary and the pipeline: how it was presented. */
export function presentedSummary(p: Project): { presented: number; firstOn?: string; alternatives: number; options: number; threeD: boolean; pictures: number } {
  const list = p.presentations ?? [];
  if (!list.length) return { presented: 0, alternatives: 0, options: 0, threeD: false, pictures: 0 };
  return {
    presented: list.length, firstOn: new Date(Math.min(...list.map((x) => x.at))).toISOString().slice(0, 10),
    alternatives: Math.max(...list.map((x) => x.altIds.length)), options: Math.max(...list.map((x) => x.optionNames.length)),
    threeD: list.some((x) => x.threeD), pictures: Math.max(...list.map((x) => x.pictures)),
  };
}
