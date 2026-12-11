// Presenting a project to the customer: the owner picks what to show (which design alternatives,
// which optional upgrades, which pictures, which comparisons) and adds notes in the customer's terms.
// From that: each alternative's price as the proposal would have it (its own estimating choices), its
// scope and materials, its pictures, side-by-side comparisons (finishes, hardware, lighting), the
// optional upgrades with their prices, and a downloadable package. Only what a customer sees: no
// costs, margins, labor standards, hours or manufacturing detail; checked before anything leaves.
// Each presentation is logged on the job (what was shown, and how), for the sales record.
import type { Project } from './types';
import { activeAltId, altTabs, clientAltIds, switchAlt } from './alternatives';
import { quoteTotals, proposalTitle, clientOf, clientName } from './client';
import { materialsOf, optionPrices, proposalSummary, type ProposalArea, type ProposalOption } from './proposal';
import { pullFinishes, pullStyles } from './pulls';
import { designKey, designKeyFor, renderOf, type RenderImage } from './rendering';
import { designFingerprint } from './revisions';
import { AI_DISCLAIMER, AI_LABEL, presentablePictures, sourceOf, withModelCompanions } from './renderLook';
import { uid } from './defaults';
import { lightingParts } from './cabinetLighting';

export interface PresentationPlan {
  id: string;
  title: string;
  /** Alternatives to show, in order (every one cleared for the client when empty; one not cleared is never shown). */
  altIds: string[];
  /** Optional upgrades offered, by name (all when unset). */
  optionNames?: string[];
  /** Pictures to show, in order (all presentable ones when empty). */
  pictureIds: string[];
  /** What to include. */
  show: { pictures: boolean; compare: boolean; scope: boolean; materials: boolean; pricing: boolean; options: boolean; elevations: boolean };
  /** In the customer's terms: what we heard, what's included, next steps. */
  notes: string;
  /** The picture on the cover (the first model rendering of the first design shown when unset or no longer shown). */
  coverId?: string;
  updatedAt: number;
}
export const newPlan = (p: Project): PresentationPlan => ({ id: uid('pres'), title: proposalTitle(p).replace(/Proposal$/, 'Design Presentation'), altIds: [], pictureIds: [], show: { pictures: true, compare: true, scope: true, materials: true, pricing: true, options: true, elevations: true }, notes: '', updatedAt: Date.now() });

/**
 * A design's reference as the customer reads it: the first eight characters of its revision fingerprint
 * (the one approvals, signatures and the production release record), grouped. The same design always
 * has the same reference; any change the customer would see, or a different alternative, gives another.
 */
export const designRef = (fingerprint: string) => fingerprint.slice(0, 8).toUpperCase().replace(/^(.{4})(.{4})$/, '$1-$2');

export interface AltView {
  id: string; name: string;
  /** Which revision of this design is shown: its fingerprint, and the reference the customer reads. */
  fingerprint: string; ref: string;
  price: number; deposit: number;
  areas: ProposalArea[];
  materials: { label: string; value: string }[];
  /** For comparing: finish, doors, hardware, top, lighting, said plainly. */
  compare: Record<'Finish' | 'Doors' | 'Hardware' | 'Tops' | 'Lighting', string>;
  pictures: { id: string; name: string; url: string; shotId?: string; mood?: string; label?: string; disclaimer?: string }[];
}
/** The version of the customer presentation's shape, for anything that reads it later (the package's JSON, a tablet). */
export const PRESENTATION_SCHEMA = 'cabinet-studio.presentation/1';
export interface CustomerPresentation {
  schema: typeof PRESENTATION_SCHEMA;
  /** This presentation's reference: from the plan and the exact designs shown, so a changed design gives a new one. */
  reference: string;
  /** Issued (YYYY-MM-DD), and as the customer reads it. */
  issued: string;
  title: string; client: string; date: string;
  /** The cover picture (one of the pictures shown), if there is one. */
  cover?: AltView['pictures'][number] & { altId: string };
  alternatives: AltView[];
  /** Pictures of the same view in each alternative, side by side. */
  pairs: { shot: string; byAlt: { id: string; altId: string; url: string; name: string }[] }[];
  /** The same view by day, in the evening and at golden hour. */
  lighting: { shot: string; byMood: { id: string; mood: string; url: string }[] }[];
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

export interface WithheldPicture { id: string; name: string; why: string; /** No design key to check (older picture): the owner may review it and mark it current. */ unverified?: boolean }
/**
 * Which designs and pictures a plan shows, and which pictures are held back (for the owner, never the
 * customer): only alternatives cleared for the client; only pictures of those designs; and only pictures
 * of the design as it is now. One rendered before the design changed (its design key no longer matches the
 * alternative's) is held back, and so is an AI picture whose model rendering is held back or missing.
 */
export function presentationPictures(p: Project, plan: PresentationPlan) {
  const tabs = altTabs(p);
  // Only alternatives cleared for the client: an internal one never goes out, even if a plan names it
  const cleared = clientAltIds(p);
  const ids = (plan.altIds.length ? plan.altIds : cleared).filter((id) => cleared.includes(id));
  const r = renderOf(p);
  const { pictures: all } = presentablePictures(r.images.filter((i) => i.kind === 'rendering'));
  // A picture made before alternatives were kept apart belongs to the design on screen
  const altOf = (i: { altId?: string }) => i.altId ?? (tabs.length < 2 ? (ids[0] ?? activeAltId(p)) : activeAltId(p));
  const ofShown = (i: (typeof all)[number]) => ids.includes(altOf(i));
  const keys = new Map(tabs.map((t) => [t.id, designKey(withAlt(p, t.id))]));
  if (!tabs.length) keys.set(activeAltId(p), designKey(p));
  const withheld: WithheldPicture[] = [];
  const current = all.filter(ofShown).filter((i) => {
    // A model rendering of an earlier version of its design isn't what the customer would get
    // A model rendering with no design key (made before pictures recorded one) can't be checked: unverified, held back until the owner reviews it or renders it again
    if (!i.design && sourceOf(i) === 'model') { withheld.push({ id: i.id, name: i.note?.trim() || i.name, why: 'unverified: made before pictures recorded their design. Check it against the design and mark it current, or render it again', unverified: true }); return false; }
    if (i.design && sourceOf(i) !== 'ai' && i.design !== keys.get(altOf(i))) {
      // Before 6.4 the photo render stamped an alternative's picture with the design on screen's key, so it can't be checked: rendered again, it can
      const other = [...keys.entries()].some(([id, k]) => id !== altOf(i) && k === i.design);
      withheld.push({ id: i.id, name: i.note?.trim() || i.name, why: other ? 'its design record names another design (an earlier version of Photo render), so it can’t be checked: render it again' : 'rendered before the design changed: render it again' });
      return false;
    }
    return true;
  });
  // An AI picture only beside its model rendering: one whose rendering is held back goes too
  const pictures = current.filter((i) => {
    if (sourceOf(i) === 'ai' && i.fromId && withheld.some((w) => w.id === i.fromId)) { withheld.push({ id: i.id, name: i.note?.trim() || i.name, why: 'made from a rendering of an earlier version of the design' }); return false; }
    return true;
  });
  const picked = plan.pictureIds.length ? plan.pictureIds.map((id) => pictures.find((x) => x.id === id)).filter((x): x is NonNullable<typeof x> => !!x) : pictures;
  const chosen = withModelCompanions(picked, pictures);
  return { tabs, ids, chosen, withheld, altOf, render: r };
}

/**
 * The owner has looked at an unverified picture (no design key) and says it shows its design as it is now:
 * it's stamped with that design's key and the review is recorded, so it's checked like any other from here on
 * (a later change to the design makes it out of date). Pictures that already have a key are left alone.
 */
export function markReviewed(p: Project, pictureId: string, at = Date.now()): Project {
  const r = renderOf(p);
  const img = r.images.find((i) => i.id === pictureId);
  if (!img || img.design || sourceOf(img) !== 'model') return p;
  return { ...p, render: { ...r, images: r.images.map((i) => (i.id === pictureId ? { ...i, design: designKeyFor(p, i.altId), reviewedAt: at } : i)) } };
}

/** A short, stable hash (FNV-1a), base 36. */
const shortHash = (text: string) => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36).toUpperCase().padStart(7, '0'); };

/** What the customer sees, from the plan. */
export function presentationData(p: Project, plan: PresentationPlan, today = new Date()): CustomerPresentation {
  const { tabs, ids, chosen, altOf, render: r } = presentationPictures(p, plan);
  const alternatives: AltView[] = ids.map((id) => {
    const q = withAlt(p, id);
    const t = tabs.find((x) => x.id === id)!;
    const { total, deposit } = quoteTotals(q);
    const sum = proposalSummary(q);
    const fingerprint = designFingerprint(q);
    // An alternative's pictures: those rendered for it; with one design, every chosen picture
    const own = chosen.filter((i) => altOf(i) === id);
    return { id, name: t.name, fingerprint, ref: designRef(fingerprint), price: total, deposit, areas: sum.areas, materials: materialsOf(q), compare: compareOf(q), pictures: own.map(pictureOf) };
  });
  // The cover: the owner's pick if it's still shown, else the first model rendering (a model one, never AI, unless the owner chose it)
  const shownPics = alternatives.flatMap((a) => a.pictures.map((x) => ({ ...x, altId: a.id })));
  const cover = shownPics.find((x) => x.id === plan.coverId) ?? shownPics.find((x) => !x.label);
  // Comparisons are of model renderings only: the engineered design, view for view
  const model = chosen.filter((i) => sourceOf(i) === 'model');
  const byShot = new Map<string, { id: string; altId: string; url: string; name: string }[]>();
  // The same view in the same light, one picture per design (the evening of one design is compared with the evening of another, never its own daytime)
  const moodName = { day: '', evening: ', in the evening', golden: ', late afternoon' } as const;
  for (const i of model) if (i.shotId && i.altId && ids.includes(i.altId)) { const k = `${i.shotId}|${i.mood ?? 'day'}`; const list = byShot.get(k) ?? []; if (!list.some((x) => x.altId === i.altId)) byShot.set(k, [...list, { id: i.id, altId: i.altId, url: i.url, name: i.altName ?? '' }]); }
  const pairs = [...byShot.entries()].filter(([, v]) => v.length > 1).map(([key, v]) => { const [shot, mood] = key.split('|'); return { shot: `${r.shots?.find((s) => s.id === shot)?.name ?? 'View'}${moodName[mood as keyof typeof moodName] ?? ''}`, byAlt: [...v].sort((x, y) => ids.indexOf(x.altId) - ids.indexOf(y.altId)) }; });
  const byMood = new Map<string, { id: string; mood: string; url: string }[]>();
  // The same view of one design in different light (model renderings of an alternative shown, or the one design)
  for (const i of model) if (i.shotId && i.mood) byMood.set(`${i.altId ?? ''}|${i.shotId}`, [...(byMood.get(`${i.altId ?? ''}|${i.shotId}`) ?? []), { id: i.id, mood: i.mood, url: i.url }]);
  const altName = (id: string) => tabs.find((t) => t.id === id)?.name ?? '';
  const lighting = [...byMood.entries()].filter(([, v]) => new Set(v.map((x) => x.mood)).size > 1).map(([key, v]) => { const [alt, shot] = key.split('|'); const name = r.shots?.find((s) => s.id === shot)?.name ?? 'View'; return { shot: alt && ids.length > 1 ? `${altName(alt)}: ${name}` : name, byMood: v }; });
  const options = optionPrices(p).filter((o) => !plan.optionNames || plan.optionNames.includes(o.label));
  const disclaimers = [
    // No terms of our own here (validity, payment): the proposal and its terms govern
    'Prices are for the design shown. Your proposal and its terms govern; final sizes come from the shop drawings you approve.',
    ...(chosen.some((i) => sourceOf(i) === 'ai') ? [`${AI_LABEL}: ${AI_DISCLAIMER}`] : []),
  ];
  const issued = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const reference = `P-${shortHash(`${plan.id}|${alternatives.map((a) => `${a.id}:${a.fingerprint}`).join(',')}`)}`;
  return { schema: PRESENTATION_SCHEMA, reference, issued, title: plan.title, client: clientName(clientOf(p)), date: today.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), ...(cover ? { cover } : {}), alternatives, pairs, lighting, options, notes: plan.notes, disclaimers };
}

/**
 * What must never reach a customer: costs, margins, markup, labor standards and hours, rates, overhead,
 * profit, manufacturing detail. Returns the offending paths (empty = safe).
 */
const PRIVATE = /^(cost|costs|materialsCost|margin|markup|labor|laborHours|hours|estHours|rate|rates|overhead|profit|wage|standards|shopHours|installHours|cutlist|parts|toolpath|gcode|sheets|bf|boardFeet|supplier|eagle|order|exchange)$/i;
export function privateFields(o: unknown, path = ''): string[] {
  if (Array.isArray(o)) return o.flatMap((x, i) => privateFields(x, `${path}[${i}]`));
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => [...(PRIVATE.test(k) ? [`${path}.${k}`] : []), ...privateFields(v, `${path}.${k}`)]);
  return [];
}

const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The presentation as one document to download, print or send. Laid out to be read, shared and printed:
 * a cover with the featured picture, who it's for, and the designs in it with their references; our notes;
 * the pictures (the lead one large, the rest two across; AI ones labelled, beside their model rendering);
 * the designs side by side with their pictures; day and evening; each design's scope beside its materials
 * and price; optional upgrades; the fine print with the presentation's and designs' references; and the
 * drawings (every room's walls, each furniture piece) two to a printed page, last. Pictures are embedded (data URLs given in `images` by id), so it
 * stands alone, offline; a printed page carries the reference and the page number in its footer.
 */
export function packageHtml(d: CustomerPresentation, opts: { images: Record<string, string>; elevations?: { name: string; svg: string }[]; show: PresentationPlan['show']; shop: string[]; /** The drawings' own styles, for the elevations. */ drawingCss?: string }): string {
  // Embedded pictures only (data URLs): the package works with no connection, and a picture that couldn't be embedded is left out
  const data = (id: string) => (opts.images[id]?.startsWith('data:image/') ? opts.images[id] : '');
  const many = d.alternatives.length > 1;
  const fig = (id: string, alt: string, label?: string, cls = '') => (data(id) ? `<figure${cls ? ` class="${cls}"` : ''}><img src="${data(id)}" alt="${esc(alt)}">${label ? `<figcaption class="ai">${esc(label)}: may differ from the engineered design.</figcaption>` : `<figcaption>${esc(alt)}</figcaption>`}</figure>` : '');
  const rows = (list: { label: string; value: string }[]) => `<table class="spec">${list.map((m) => `<tr><th>${esc(m.label)}</th><td>${esc(m.value)}</td></tr>`).join('')}</table>`;
  const keys = ['Finish', 'Doors', 'Hardware', 'Tops', 'Lighting'] as const;
  const refOf = (a: AltView) => `<span class="ref">Design reference ${esc(a.ref)}</span>`;
  // The lead picture of each design (a model rendering where there is one), for the cover and the comparison
  const lead = (a: AltView) => a.pictures.find((x) => !x.label && data(x.id)) ?? a.pictures.find((x) => data(x.id));
  const cover = d.cover && data(d.cover.id) ? d.cover : undefined;
  const named = (a: AltView, name: string) => (many && !name.startsWith(a.name) ? `${a.name}: ${name}` : name);
  // 3. The pictures section: those not already in a comparison (the same view of each design, or by day and evening), so none is shown twice
  const compared = new Set(opts.show.compare ? [...(many ? d.pairs.filter((pr) => pr.byAlt.every((x) => data(x.id))).flatMap((pr) => pr.byAlt.map((x) => x.id)) : []), ...d.lighting.filter((l) => l.byMood.every((x) => data(x.id))).flatMap((l) => l.byMood.map((x) => x.id))] : []);
  const pics = opts.show.pictures ? d.alternatives.flatMap((a) => a.pictures.filter((x) => data(x.id) && x.id !== cover?.id && !compared.has(x.id)).map((x) => ({ x, alt: named(a, x.name) }))) : [];
  // 1. One design: "Your design", never the app's own name for it ("Design A")
  const label = (a: AltView) => (many ? a.name : 'Your design');
  const notes = d.notes.trim();
  const body = [
    `<section class="cover"><p class="shop">${opts.shop.map(esc).join('<br>')}</p><h1>${esc(d.title)}</h1><p class="for">Prepared for ${esc(d.client || 'you')} · ${esc(d.date)}</p>`
      + (cover && opts.show.pictures ? `<figure class="hero"><img src="${data(cover.id)}" alt="${esc(cover.name)}">${cover.label ? `<figcaption class="ai">${esc(cover.label)}: may differ from the engineered design.</figcaption>` : `<figcaption>${esc((() => { const a = d.alternatives.find((x) => x.id === cover.altId); return a ? named(a, cover.name) : cover.name; })())}</figcaption>`}</figure>` : '')
      + `<div class="designs"><p class="k">${many ? 'The designs in this presentation' : 'The design in this presentation'}</p><ul>${d.alternatives.map((a) => `<li><b>${esc(label(a))}</b> ${refOf(a)}${opts.show.pricing ? ` <span class="amt">${money(a.price)}</span>` : ''}</li>`).join('')}</ul></div>`
      + `<p class="pref">Presentation ${esc(d.reference)} · issued ${esc(d.issued)}</p></section>`,
    notes || pics.length ? `<section class="intro">${notes ? `<h2>Our understanding</h2><div class="notes">${notes.split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join('')}</div>` : ''}${pics.length ? `<h2>The design</h2><div class="pics">${pics.map((p, i) => fig(p.x.id, p.alt, p.x.label, i === 0 && pics.length % 2 === 1 ? 'wide' : '')).join('')}</div>` : ''}</section>` : '',
    opts.show.compare && many ? `<section class="compare"><h2>Side by side</h2><table class="cmp"><thead><tr><th></th>${d.alternatives.map((a) => `<th>${esc(a.name)}<br>${refOf(a)}</th>`).join('')}</tr></thead><tbody>`
      + (opts.show.pictures && d.alternatives.some((a) => lead(a)) ? `<tr class="thumbs"><th></th>${d.alternatives.map((a) => { const l = lead(a); return `<td>${l ? `<img src="${data(l.id)}" alt="${esc(`${a.name}: ${l.name}`)}">${l.label ? `<span class="ai-tag">${esc(l.label)}</span>` : ''}` : ''}</td>`; }).join('')}</tr>` : '')
      + `${keys.map((k) => `<tr><th>${k}</th>${d.alternatives.map((a) => `<td>${esc(a.compare[k] || '—')}</td>`).join('')}</tr>`).join('')}${opts.show.pricing ? `<tr class="total"><th>Price</th>${d.alternatives.map((a) => `<td><b>${money(a.price)}</b></td>`).join('')}</tr>` : ''}</tbody></table>`
      + `${d.pairs.filter((pr) => pr.byAlt.every((x) => data(x.id))).map((pr) => `<div class="group"><h3>${esc(pr.shot)}</h3><div class="pair">${pr.byAlt.map((x) => `<figure><img src="${data(x.id)}" alt="${esc(`${x.name}: ${pr.shot}`)}"><figcaption>${esc(x.name)}</figcaption></figure>`).join('')}</div></div>`).join('')}</section>` : '',
    opts.show.compare && d.lighting.some((l) => l.byMood.every((x) => data(x.id))) ? `<section><h2>Day and evening</h2>${d.lighting.filter((l) => l.byMood.every((x) => data(x.id))).map((l) => `<div class="group"><h3>${esc(l.shot)}</h3><div class="pair">${l.byMood.map((x) => `<figure><img src="${data(x.id)}" alt="${esc(l.shot)}"><figcaption>${esc(x.mood === 'day' ? 'Daylight' : x.mood === 'golden' ? 'Late afternoon' : 'Evening, lights on')}</figcaption></figure>`).join('')}</div></div>`).join('')}</section>` : '',
    ...d.alternatives.map((a) => {
      const scope = opts.show.scope ? a.areas.map((ar) => `<h3>${esc(ar.title)}</h3><ul>${ar.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('') : '';
      const side = `${opts.show.materials ? `<h3>Materials and finishes</h3>${rows(a.materials)}` : ''}${opts.show.pricing ? `<div class="price"><span>Price</span> <b>${money(a.price)}</b><br><span class="muted">deposit ${money(a.deposit)}</span></div>` : ''}`;
      return scope || side ? `<section class="alt"><h2>${esc(many ? a.name : 'What’s included')}</h2><p class="sub">${refOf(a)}</p><div class="cols">${scope ? `<div class="scope">${scope}</div>` : ''}${side ? `<div class="side">${side}</div>` : ''}</div></section>` : '';
    }),
    opts.show.options && d.options.length ? `<section><h2>Optional upgrades</h2><table class="spec">${d.options.map((o) => `<tr><th>${esc(o.label)}${o.items.length ? `<br><span class="muted">${esc(o.items.join('; '))}</span>` : ''}</th><td class="amt">${opts.show.pricing ? `add ${money(o.price)}` : ''}</td></tr>`).join('')}</table></section>` : '',
    `<section class="fine">${d.disclaimers.map((x) => `<p>${esc(x)}</p>`).join('')}<p>Presentation ${esc(d.reference)}, issued ${esc(d.issued)}. ${many ? 'Each design’s reference identifies the exact version shown here' : 'The design reference identifies the exact version shown here'} (${d.alternatives.map((a) => `${esc(label(a))}: ${esc(a.ref)}`).join('; ')}); a later change to a design gives it a new reference.</p></section>`,
    opts.show.elevations && opts.elevations?.length ? `<section class="drawings"><h2>Drawings</h2><div class="elevs">${opts.elevations.map((e) => `<figure class="elev">${e.svg}<figcaption>${esc(e.name)}</figcaption></figure>`).join('')}</div><p class="muted">For the look and layout; exact sizes come with the shop drawings you approve after signing.</p></section>` : '',
  ].filter(Boolean).join('\n');
  // The printed footer: the presentation and page, in every page's margin (CSS strings, escaped)
  const cssStr = (t: string) => `"${t.replace(/[\\"]/g, '\\$&').replace(/\n/g, ' ')}"`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="presentation-reference" content="${esc(d.reference)}"><title>${esc(d.title)}</title><style>
:root{--ink:#22201c;--soft:#6b6457;--rule:#ddd6c9;--wash:#f6f3ee;--accent:#5a4632}
*{box-sizing:border-box}body{font:15px/1.55 -apple-system,'Segoe UI',system-ui,Helvetica,Arial,sans-serif;color:var(--ink);max-width:960px;margin:0 auto;padding:24px 18px;background:#fff}
h1,h2,h3{font-family:Georgia,'Times New Roman',serif;font-weight:600;color:var(--ink)}h1{font-size:36px;line-height:1.15;margin:10px 0 6px}h2{font-size:23px;border-bottom:1px solid var(--rule);padding-bottom:5px;margin:34px 0 12px}h3{font-size:16.5px;margin:16px 0 6px}
p{margin:0 0 10px}ul{margin:0 0 8px;padding-left:20px}li{margin:2px 0}
.cover{text-align:center;padding:26px 0 8px}.shop{font-size:12.5px;line-height:1.5;color:var(--soft);letter-spacing:.02em}.for{color:var(--soft);font-size:15px}
.hero{margin:18px 0 14px}.hero img{border-radius:8px;max-height:520px;object-fit:cover}
.designs{display:inline-block;text-align:left;background:var(--wash);border:1px solid var(--rule);border-radius:8px;padding:10px 16px;margin:8px auto 10px;min-width:min(520px,100%)}.designs .k{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--soft);margin:0 0 4px}.designs ul{list-style:none;padding:0;margin:0}.designs li{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;padding:3px 0}.designs .amt{margin-left:auto;font-weight:600}
.ref{font-size:12px;color:var(--soft);font-variant-numeric:tabular-nums;white-space:nowrap}.pref{font-size:12px;color:var(--soft)}.sub{margin:-6px 0 8px}
.notes{max-width:720px}
figure{margin:0}img{width:100%;border-radius:6px;display:block}figcaption{font-size:12.5px;line-height:1.4;color:var(--soft);margin-top:5px}figcaption.ai{color:#6b4a12;background:#fdf3df;border:1px solid #ecd3a0;border-radius:5px;padding:4px 6px}
.pics{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}.pics .wide{grid-column:1/-1}
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
table{width:100%;border-collapse:collapse;font-size:14px;line-height:1.45}th,td{text-align:left;vertical-align:top;padding:6px 8px;border-bottom:1px solid #ece7dd}th{color:#4a4439;font-weight:600}
.spec th{width:34%}.amt{text-align:right;white-space:nowrap;font-weight:600}
.cmp thead th{font-family:Georgia,serif;font-size:16px;vertical-align:bottom}.cmp tbody th{width:16%}.cmp .thumbs td{padding:8px}.cmp .thumbs img{aspect-ratio:16/10;object-fit:cover}.ai-tag{display:inline-block;font-size:11px;color:#6b4a12;background:#fdf3df;border-radius:4px;padding:1px 5px;margin-top:4px}.cmp .total td,.cmp .total th{border-top:2px solid var(--rule);font-size:15.5px}
.cols{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:26px;align-items:start}.cols>:only-child{grid-column:1/-1}.side h3:first-child,.scope h3:first-child{margin-top:4px}
.price{background:var(--wash);border:1px solid var(--rule);border-radius:8px;padding:10px 14px;margin-top:14px;font-size:15px}.price b{font-size:22px;font-family:Georgia,serif}
.elevs{display:grid;gap:18px}.elev svg{width:100%;height:auto;background:#fff;border:1px solid #eee;border-radius:4px}
.muted{color:var(--soft);font-weight:400;font-size:12.5px}.fine{font-size:12px;color:var(--soft);margin-top:36px;border-top:1px solid var(--rule);padding-top:10px}
${opts.drawingCss ?? ''}
@page{size:letter;margin:.55in .6in .7in;@bottom-left{content:${cssStr(`${d.title} · Presentation ${d.reference}`)};font:8pt -apple-system,system-ui,sans-serif;color:#8a8275}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8pt -apple-system,system-ui,sans-serif;color:#8a8275}}
@page:first{@bottom-left{content:none}@bottom-right{content:none}}
@media print{body{padding:0;max-width:none;font-size:10.5pt}h1{font-size:28pt}h2{font-size:16pt;margin:18pt 0 8pt}h3{font-size:12pt}
.cover{break-after:page;padding-top:.2in}.hero img{max-height:5.1in}
section{break-inside:auto}figure,tr,.pair,.group,.price,.designs,.cmp .thumbs{break-inside:avoid}h2,h3{break-after:avoid}.alt h2{break-before:auto}
.pics img{max-height:3.4in;object-fit:cover}.pics .wide img{max-height:4.6in}.pair{grid-template-columns:repeat(2,1fr)}.pair img{max-height:2.9in;object-fit:cover}
.cmp{font-size:9.5pt}.cmp .thumbs img{max-height:1.7in}.cols{gap:.3in}
.drawings{break-before:page}.elev{break-inside:avoid}.elev svg{max-height:3.85in}
.fine{break-inside:avoid}.sub{break-after:avoid}.alt .cols>div>h3:first-child{break-before:avoid}}
@media (max-width:700px){.cols{grid-template-columns:1fr;gap:4px}.pics{grid-template-columns:1fr}}
@media (max-width:520px){h1{font-size:27px}h2{font-size:20px}.cmp{display:block;overflow-x:auto}.spec th{width:42%}.designs{min-width:0;width:100%}}
</style></head><body>${body}</body></html>`;
}

/**
 * The presentation as data, for anything else that shows it (a tablet's presenting mode, the portal): the
 * same customer-safe content as the package, versioned (schema), with pictures by id and name only (the
 * files travel separately, as the package's embedded pictures or stored assets). Nothing here that the
 * package doesn't already show.
 */
export function presentationJson(d: CustomerPresentation): string {
  const noUrl = <T extends { url: string }>(x: T) => ({ ...x, url: undefined });
  return JSON.stringify({ ...d, cover: d.cover ? noUrl(d.cover) : undefined, alternatives: d.alternatives.map((a) => ({ ...a, pictures: a.pictures.map(noUrl) })), pairs: d.pairs.map((pr) => ({ ...pr, byAlt: pr.byAlt.map(noUrl) })), lighting: d.lighting.map((l) => ({ ...l, byMood: l.byMood.map(noUrl) })) }, null, 1);
}

/* ---------- The sales record ---------- */

export interface PresentationLog {
  at: number; how: 'in person' | 'package' | 'portal'; altIds: string[]; optionNames: string[]; pictures: number; ai: number; threeD: boolean;
  /** What exactly was shown (6.4): the presentation's reference, each design's revision fingerprint, and the pictures by id. Unset on older entries. */
  reference?: string; designs?: { altId: string; fingerprint: string }[]; pictureIds?: string[];
}
/** The log entry's record of what a presentation showed. */
export const shownRecord = (d: CustomerPresentation): Pick<PresentationLog, 'reference' | 'designs' | 'pictureIds'> => ({ reference: d.reference, designs: d.alternatives.map((a) => ({ altId: a.id, fingerprint: a.fingerprint })), pictureIds: d.alternatives.flatMap((a) => a.pictures.map((x) => x.id)) });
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

/** A phrase without its asides in parentheses: "Unlacquered (living) brass, bar pulls" reads "Unlacquered brass, bar pulls" (never cut at the first parenthesis). */
export const withoutAsides = (x: string) => x.replace(/\s*\([^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim();
