// Work package 6.4, customer-facing quality: what a customer presentation shows and how it reads.
//   Provenance: every design shown carries its design reference (from its revision fingerprint), the
//     presentation its own reference; both change when a design changes, and the log records exactly
//     what was shown.
//   Approved visuals: only pictures of a design as it is now; a picture rendered before the design
//     changed is held back (and an AI picture made from it), said to the owner, never to the customer.
//   The cover's featured picture; the denser layout (scope beside materials, pictures in the comparison,
//     drawings two to a printed page, a printed footer with the reference and page).
//   The reusable data (cabinet-studio.presentation/1), customer-safe like the package.
//   The portal's priced designs carry the same reference.
//   P5-01, -02, -06, -08 in the presentation's own text (P5-03, -04, -05, -07 on the portal: check:phase6).
//   In a test browser: printed to PDF (its text checked, the footer, nothing too tall for a page),
//     offline, and on a phone. Fictional samples; nothing is sent anywhere.   npm run check:presentation
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import { normalize } from '../src/store';
import { sampleProject } from '../src/model/defaults';
import { addAlt, altTabs, switchAlt } from '../src/model/alternatives';
import { designKey, designKeyFor, outOfDate } from '../src/model/rendering';
import { designFingerprint } from '../src/model/revisions';
import { designRef, logPresentation, markReviewed, newPlan, packageHtml, presentationData, presentationJson, presentationPictures, privateFields, shownRecord, withAlt, PRESENTATION_SCHEMA, type PresentationPlan } from '../src/model/presentation';
import { presentationDrawings } from '../src/drawings/presentationDrawings';
import { drawingCss } from '../src/drawings/draw';
import { customerFindings, externalRefs, imageMetadata } from '../src/model/customerSafe';
import { careFor } from '../src/model/showroomText';
import { quoteTotals } from '../src/model/client';
import { furnitureJob, multiRoom } from './review/samples';
import worker from '../portal/src/worker';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };

/** A small solid-color PNG (a stand-in rendering), optionally carrying a text chunk. */
function png(rgb: [number, number, number], w = 160, h = 100, text?: string): string {
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return `data:image/png;base64,${Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', ihdr), ...(text ? [chunk('tEXt', Buffer.from(`Comment\0${text}`, 'latin1'))] : []), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
const strip = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '');

/* ---------- A job with three designs (one internal) and pictures of each ---------- */
let p: Project = normalize(sampleProject());
p = { ...p, name: 'Presentation 6.4', client: { ...(p.client ?? {}), first: 'Fictional', last: 'Customer' } as never };
p = addAlt(p, 'Stained walnut');
p = { ...p, settings: { ...p.settings, finish: 'stain', woodSpecies: 'Walnut', doorMaterial: 'Walnut', pullFinish: 'unlacquered-brass' } as never };
p = addAlt(p, 'Internal budget option');
const [A, W, I] = altTabs(p).map((t) => t.id);
p = switchAlt(p, A);
const key = (id: string) => designKey(withAlt(p, id));
const pic = (id: string, alt: string, extra: Record<string, unknown>, rgb: [number, number, number]) => ({ id, kind: 'rendering' as const, url: png(rgb), name: 'Photo render', note: id, at: 1, source: 'model' as const, altId: alt, altName: altTabs(p).find((t) => t.id === alt)?.name, shotId: 's1', mood: 'day' as const, design: key(alt), ...extra });
p = { ...p, clientAlts: [A, W], render: { ...(p.render ?? {}), shots: [{ id: 's1', name: 'From the doorway', pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 50, aspect: 1.6 }, { id: 's2', name: 'At the range', pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 50, aspect: 1.6 }], images: [
  pic('a-door', A, {}, [210, 200, 180]),
  pic('a-door-eve', A, { mood: 'evening' }, [80, 70, 50]),
  pic('w-door', W, {}, [120, 80, 50]),
  pic('w-range', W, { shotId: 's2' }, [110, 70, 40]),
  pic('i-door', I, {}, [10, 120, 10]),
  { id: 'ai-a', kind: 'rendering' as const, url: png([230, 210, 190]), name: 'Gemini', note: 'Painted, styled', at: 2, source: 'ai' as const, altId: A, fromId: 'a-door' },
] } } as Project;
const plan: PresentationPlan = { ...newPlan(p), id: 'pres-test', notes: 'You asked for a warmer kitchen with more drawers.' };
const images = Object.fromEntries((p.render?.images ?? []).map((i) => [i.id, i.url]));
const d = presentationData(p, plan, new Date(2026, 10, 30));

/* ---------- Provenance: the design and presentation references ---------- */
{
  const a = d.alternatives.find((x) => x.id === A)!, w = d.alternatives.find((x) => x.id === W)!;
  eq('each design shown carries its revision fingerprint (the one approvals and the release record) and its reference', `${a.fingerprint === designFingerprint(withAlt(p, A))}|${a.ref === designRef(a.fingerprint)}|${/^[0-9A-F]{4}-[0-9A-F]{4}$/.test(a.ref)}`, 'true|true|true');
  eq('…two designs, two references', a.ref !== w.ref, true);
  const changed = { ...p, cabinets: p.cabinets.map((c, i) => (i === 0 ? { ...c, width: c.width + 3 } : c)) };
  const d2 = presentationData(changed, plan, new Date(2026, 10, 30));
  eq('a change the customer would see gives the design a new reference, and the presentation a new reference', `${d2.alternatives.find((x) => x.id === A)!.ref !== a.ref}|${d2.reference !== d.reference}`, 'true|true');
  eq('the same plan and designs: the same references (made again later)', `${presentationData(p, plan, new Date(2026, 11, 2)).reference === d.reference}|${/^P-[0-9A-Z]{7}$/.test(d.reference)}`, 'true|true');
  eq('versioned, with the issue date', `${d.schema}|${d.issued}`, `${PRESENTATION_SCHEMA}|2026-11-30`);
  const logged = logPresentation(p, { how: 'package', altIds: d.alternatives.map((x) => x.id), optionNames: [], pictures: 3, ai: 1, threeD: false, ...shownRecord(d) }, 1).presentations!.at(-1)!;
  eq('the log records exactly what was shown: the presentation, each design’s fingerprint, the pictures', `${logged.reference === d.reference}|${logged.designs?.map((x) => `${x.altId}:${x.fingerprint}`).join()}|${logged.pictureIds?.join()}`, `true|${A}:${a.fingerprint},${W}:${w.fingerprint}|${d.alternatives.flatMap((x) => x.pictures.map((y) => y.id)).join()}`);
}

/* ---------- Approved visuals: current pictures only ---------- */
{
  eq('pictures of the designs as they are now all go (none held back)', `${presentationPictures(p, plan).withheld.length}|${d.alternatives.flatMap((x) => x.pictures.map((y) => y.id)).sort().join()}`, '0|a-door,a-door-eve,ai-a,w-door,w-range');
  // The painted design changes after its pictures were rendered
  const moved = { ...p, cabinets: p.cabinets.map((c, i) => (i === 0 ? { ...c, width: c.width + 3 } : c)) };
  const { withheld } = presentationPictures(moved, plan);
  const dm = presentationData(moved, plan);
  eq('the design changed: its pictures are held back, saying why; the AI picture made from one goes too', `${withheld.map((x) => x.id).sort().join()}|${withheld.every((x) => /design changed|earlier version/.test(x.why))}`, 'a-door,a-door-eve,ai-a|true');
  eq('…and none of them reaches the customer; the other design’s pictures still do', `${dm.alternatives.flatMap((x) => x.pictures.map((y) => y.id)).sort().join()}|${dm.lighting.length}`, 'w-door,w-range|0');
  const html = packageHtml(dm, { images, show: plan.show, shop: ['Fictional Shop'] });
  eq('…nor the package (as pictures or names)', /a-door|Painted, styled/.test(strip(html)) || html.includes(images['a-door']), false);
  const older = { ...p, render: { ...p.render!, images: p.render!.images.map((i) => (i.id === 'w-door' ? { ...i, design: undefined } : i)) } };
  const unv = presentationPictures(older, plan).withheld.find((x) => x.id === 'w-door');
  eq('6.5: an older model rendering with no design key is unverified: held back, saying so, and offered for review', `${presentationData(older, plan).alternatives.find((x) => x.id === W)!.pictures.some((x) => x.id === 'w-door')}|${unv?.unverified}|${/unverified[\s\S]*mark it current, or render it again/.test(unv?.why ?? '')}`, 'false|true|true');
  const reviewed = markReviewed(older, 'w-door', 5);
  eq('…once the owner marks it current it’s shown, stamped with its own design’s key and the review recorded', `${presentationData(reviewed, plan).alternatives.find((x) => x.id === W)!.pictures.some((x) => x.id === 'w-door')}|${reviewed.render!.images.find((i) => i.id === 'w-door')!.design === key(W)}|${reviewed.render!.images.find((i) => i.id === 'w-door')!.reviewedAt}`, 'true|true|5');
  eq('…and from then on it’s checked like any other: a change to its design holds it back again', presentationPictures({ ...switchAlt(reviewed, W), cabinets: switchAlt(reviewed, W).cabinets.map((c, i) => (i === 0 ? { ...c, width: c.width + 2 } : c)) }, { ...plan }).withheld.some((x) => x.id === 'w-door' && !x.unverified), true);
  eq('…marking only applies to unverified model renderings (a keyed or AI picture is left alone)', `${markReviewed(p, 'a-door') === p}|${markReviewed(p, 'ai-a') === p}`, 'true|true');
}

/* ---------- Each picture checked against the design it shows (the photo render's stamp, 6.4) ---------- */
{
  eq('a picture’s design key is its own alternative’s, whichever design is on screen', `${designKeyFor(p, W) === designKey(switchAlt(p, W))}|${designKeyFor(switchAlt(p, W), A) === designKey(p)}|${designKeyFor(p) === designKey(p)}|${designKeyFor(p, 'gone') === designKey(p)}`, 'true|true|true|true');
  eq('out of date on the Rendering tab: none while every design is as rendered (each alternative checked against its own design)', outOfDate(p).length, 0);
  const otherOnScreen = switchAlt(p, W);
  eq('…the same with another design on screen (it was flagging other designs’ pictures before)', outOfDate(otherOnScreen).length, 0);
  const wMoved = switchAlt({ ...otherOnScreen, cabinets: otherOnScreen.cabinets.map((c, i) => (i === 0 ? { ...c, width: c.width + 3 } : c)) }, A);
  eq('…and a change to the walnut design flags only the walnut pictures', outOfDate(wMoved).map((i) => i.id).sort().join(), 'w-door,w-range');
  // A walnut picture stamped with the painted design's key, as the photo render did before 6.4
  const misStamped = { ...p, render: { ...p.render!, images: p.render!.images.map((i) => (i.id === 'w-door' ? { ...i, design: key(A) } : i)) } } as Project;
  const w = presentationPictures(misStamped, plan).withheld.find((x) => x.id === 'w-door');
  eq('a picture stamped with another design’s key (the earlier photo render) is held back, saying it can’t be checked and to render it again', `${!!w}|${/another design[\s\S]*render it again/.test(w?.why ?? '')}`, 'true|true');
}

/* ---------- The cover ---------- */
{
  eq('the cover: the first model rendering of the first design shown', `${d.cover?.id}|${d.cover?.altId === A}`, 'a-door|true');
  eq('…or the owner’s pick', presentationData(p, { ...plan, coverId: 'w-range' }).cover?.id, 'w-range');
  eq('…never a picture of the internal design (back to the first model rendering)', presentationData(p, { ...plan, coverId: 'i-door' }).cover?.id, 'a-door');
  eq('…an AI picture only when the owner picks it, and then labelled', `${presentationData(p, { ...plan, coverId: 'ai-a' }).cover?.label ? 'labelled' : 'no'}`, 'labelled');
  const html = packageHtml(d, { images, show: plan.show, shop: ['Fictional Shop'] });
  eq('the package’s cover has the picture, the designs with their references and prices, and the presentation’s reference', [/<section class="cover">[\s\S]*<figure class="hero"><img src="data:image\/png/.test(html), /<section class="cover">[\s\S]*Design reference [0-9A-F]{4}-[0-9A-F]{4}[\s\S]*\$\d/.test(html), new RegExp(`Presentation ${d.reference} · issued 2026-11-30`).test(html)].join(), 'true,true,true');
}

/* ---------- The internal design, everywhere ---------- */
{
  const html = packageHtml(d, { images, elevations: presentationDrawings(p, d), show: plan.show, shop: ['Fictional Shop'], drawingCss });
  const json = presentationJson(d);
  const iRef = designRef(designFingerprint(withAlt(p, I)));
  const iPrice = `$${Math.round(quoteTotals(withAlt(p, I)).total).toLocaleString('en-US')}`;
  eq('the internal design is in neither the package nor the data: name, picture, reference', [/Internal budget option/.test(html + json), /i-door/.test(html + json), html.includes(images['i-door']), (html + json).includes(iRef)].join(), 'false,false,false,false');
  eq('…its price shows only if another design shares it', !html.includes(iPrice) || d.alternatives.some((x) => `$${Math.round(x.price).toLocaleString('en-US')}` === iPrice), true);
}

/* ---------- The package's layout ---------- */
{
  const html = packageHtml(d, { images, elevations: presentationDrawings(p, d), show: plan.show, shop: ['Fictional Shop'], drawingCss });
  eq('the comparison shows each design’s picture above its finish, doors, hardware, tops, lighting and price', /<table class="cmp">[\s\S]*<tr class="thumbs">(<th><\/th>)?(<td><img src="data:image\/png[^"]*" alt="[^"]+">(<span class="ai-tag">[^<]*<\/span>)?<\/td>){2}<\/tr>/.test(html), true);
  eq('each design: what’s included beside its materials and price (two columns, one on a phone)', `${(html.match(/<div class="cols"><div class="scope">[\s\S]*?<\/div><div class="side">/g) ?? []).length}|${/@media \(max-width:700px\)\{\.cols\{grid-template-columns:1fr/.test(html)}`, '2|true');
  eq('no design forced onto a page of its own (no half-empty pages); the cover and the drawings start pages', `${/\.alt h2\{break-before:auto\}/.test(html)}|${/\.cover\{break-after:page/.test(html)}|${/\.drawings\{break-before:page\}/.test(html)}`, 'true|true|true');
  eq('drawings: each design’s wall elevations, sized to go two to a printed page', `${(html.match(/<figure class="elev">/g) ?? []).length >= 2}|${/\.elev svg\{max-height:3\.85in\}/.test(html)}`, 'true|true');
  eq('the printed footer: the presentation’s reference and the page, on every page after the cover', `${new RegExp(`@bottom-left\\{content:"[^"]*Presentation ${d.reference}"`).test(html)}|${/counter\(page\) " of " counter\(pages\)/.test(html)}|${/@page:first\{@bottom-left\{content:none\}/.test(html)}`, 'true|true|true');
  eq('the fine print names the presentation and each design’s reference', new RegExp(`Presentation ${d.reference}, issued 2026-11-30[\\s\\S]*${d.alternatives[0].ref}[\\s\\S]*${d.alternatives[1].ref}`).test(html), true);
  eq('nothing internal, nothing online', `${customerFindings(html).map((f) => f.text).join(' | ')}|${externalRefs(html).length}`, '|0');
  const noPrice = packageHtml(d, { images, show: { ...plan.show, pricing: false }, shop: [] });
  const amounts = [...d.alternatives.flatMap((x) => [x.price, x.deposit]), ...d.options.map((o) => o.price)].map((v) => `$${Math.round(v).toLocaleString('en-US')}`);
  // (A materials line may mention a fee, e.g. extra paint samples; that's the materials' own wording, not a price of the design)
  eq('prices off: no design’s price or deposit, and no upgrade’s price, anywhere (cover, comparison, designs)', amounts.filter((x) => strip(noPrice).includes(x)).join(), '');
  const noPics = packageHtml(d, { images, show: { ...plan.show, pictures: false }, shop: [] });
  eq('pictures off: no cover picture, no thumbnails, no pictures', /<img /.test(noPics.replace(/<section class="compare">[\s\S]*?<\/section>/, (s) => s.replace(/<div class="pair">[\s\S]*?<\/div>/g, ''))) && /class="hero"|class="thumbs"|class="pics"/.test(noPics), false);
}

/* ---------- No picture twice, no app names, no doubled captions ---------- */
{
  const html = packageHtml(d, { images, show: plan.show, shop: ['Fictional Shop'] });
  const srcs = [...html.matchAll(/<img src="(data:[^"]+)"/g)].map((m) => m[1]);
  const pairsAndLight = (html.split('<h2>Side by side</h2>')[1] ?? '');
  const thumbs = (pairsAndLight.match(/<tr class="thumbs">[\s\S]*?<\/tr>/) ?? [''])[0];
  const body = html.replace(thumbs, '').replace(/<section class="cover">[\s\S]*?<\/section>/, '');
  const inBody = [...body.matchAll(/<img src="(data:[^"]+)"/g)].map((m) => m[1]);
  const pairImgs = d.pairs.flatMap((pr) => pr.byAlt.map((x) => x.id)), lightImgs = d.lighting.flatMap((l) => l.byMood.map((x) => x.id));
  const picsSection = (body.split('<h2>The design</h2>')[1] ?? '').split('</section>')[0];
  eq('the pictures section repeats nothing shown in a comparison; a side-by-side row has one picture per design, in the same light', `${[...pairImgs, ...lightImgs].some((id) => picsSection.includes(images[id]))}|${new Set(pairImgs).size === pairImgs.length}|${d.pairs.every((pr) => new Set(pr.byAlt.map((x) => x.altId)).size === pr.byAlt.length)}|${d.pairs.map((pr) => pr.shot).join('/')}`, 'false|true|true|From the doorway');
  eq('…so a picture appears at most twice (its design’s row and its day-and-evening pair) and the evening one is never beside the other design’s daytime', `${Math.max(...[...new Set(inBody)].map((x) => inBody.filter((y) => y === x).length))}|${d.pairs.some((pr) => pr.byAlt.some((x) => x.id === 'a-door-eve'))}|${srcs.length > inBody.length}`, '2|false|true');
  const named = { ...p, render: { ...p.render!, images: p.render!.images.map((i) => (i.id === 'w-range' ? { ...i, note: 'Stained walnut: At the range' } : i)) } } as Project;
  const nh = packageHtml(presentationData(named, plan), { images, show: plan.show, shop: [] });
  eq('a caption names its design once, even when the picture’s note already does', `${/Stained walnut: At the range/.test(nh)}|${/Stained walnut: Stained walnut/.test(nh)}`, 'true|false');
  const one = normalize(furnitureJob());
  const oh = packageHtml(presentationData(one, { ...newPlan(one), id: 'one' }), { images: {}, show: newPlan(one).show, shop: [] });
  eq('a job with one design: “Your design” on the cover and in the fine print, never the app’s own name for it', `${/<li><b>Your design<\/b>/.test(oh)}|${/Your design: [0-9A-F]{4}-[0-9A-F]{4}/.test(oh)}|${/Design A/.test(oh)}`, 'true|true|false');
  eq('a design’s heading and reference stay with its scope when printed', /\.sub\{break-after:avoid\}/.test(html), true);
}

/* ---------- The reusable data (for a tablet's presenting mode, the portal) ---------- */
{
  const json = presentationJson(d);
  const back = JSON.parse(json) as typeof d;
  eq('the data: versioned, the same designs, references, prices and reference as the package', `${back.schema}|${back.reference === d.reference}|${back.alternatives.map((a) => `${a.name}:${a.ref}:${a.price}`).join() === d.alternatives.map((a) => `${a.name}:${a.ref}:${a.price}`).join()}`, `${PRESENTATION_SCHEMA}|true|true`);
  eq('…pictures by id (no addresses or embedded files), the cover’s too', `${/"url"|data:image/.test(json)}|${back.cover?.id}`, 'false|a-door');
  eq('…customer-safe like the package: no private fields, no internal wording', `${privateFields(back).join()}|${customerFindings(json).length}`, '|0');
}

/* ---------- P5 findings in the presentation’s own words ---------- */
{
  const nv = normalize(furnitureJob());
  const np = { ...newPlan(nv), id: 'pres-novak' };
  const nd = presentationData(nv, np, new Date(2026, 10, 30));
  const nh = strip(packageHtml(nd, { images: {}, elevations: presentationDrawings(nv, nd), show: np.show, shop: ['Fictional Shop'], drawingCss }));
  const words = nh.replace(/<svg[\s\S]*?<\/svg>/g, ' ');
  eq('P5-01 a furniture presentation has no cabinetry wording (paint-grade, face frame, prefinished birch, door style, paint color)', (words.match(/paint-grade|face[- ]frame|prefinished birch|door style|paint colou?r/gi) ?? []).join(), '');
  eq('P5-01 …it says what the furniture is made of and how it’s finished', /Solid walnut/i.test(words) && /finish/i.test(words), true);
  eq('P5-02 the bench is described as a bench, the table as a table (in the scope and the drawings)', `${/bench, approx/i.test(words)}|${/dining table/i.test(words)}|${/Matching bench · /.test(nh)}`, 'true|true|true');
  eq('P5-02 …the drawings: the table and the bench each drawn, with their sizes', (nh.match(/<figure class="elev">/g) ?? []).length, 2);
  const lists = [...words.matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1]);
  eq('P5-06 no scope line ends mid-phrase (no dangling word, comma or open parenthesis)', lists.filter((x) => /(\(|,|\b(and|with|or|the|of|to|in|a))\s*$/i.test(x.trim()) || /…$/.test(x.trim())).join(' / '), '');
  const el = normalize(multiRoom());
  const ed = presentationData(el, { ...newPlan(el), id: 'pres-ellery' });
  const walnut = ed.alternatives.find((a) => /walnut/i.test(a.name));
  eq('P5-08 the stained walnut design’s doors are walnut, as its finish is (materials and comparison)', `${/walnut/i.test(walnut?.materials.find((m) => /Doors/.test(m.label))?.value ?? '')}|${/walnut/i.test(walnut?.compare.Doors ?? '')}|${/paint-grade/i.test(walnut?.compare.Doors ?? '')}`, 'true|true|false');
  eq('P5-07 furniture care is headed for furniture (sent with the portal’s project information)', careFor(nv).heading, 'your furniture');
}

(async () => {
  /* ---------- The portal: the priced designs carry the reference ---------- */
  {
    const kv = new Map<string, string>();
    const KV = { async get(k: string, t?: string) { const v = kv.get(k); if (v == null) return null; return t === 'json' ? JSON.parse(v) : v; }, async getWithMetadata(k: string) { return { value: kv.get(k) ?? null, metadata: null }; }, async put(k: string, v: string) { kv.set(k, v); }, async delete(k: string) { kv.delete(k); }, async list({ prefix = '' }: { prefix?: string } = {}) { return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
    const env = { PORTAL: KV, SHOP_KEY: 'p64-key' } as never;
    const was = globalThis.fetch;
    globalThis.fetch = (async () => { throw new Error('no outside calls'); }) as typeof fetch;
    const call = (path: string, init?: RequestInit) => (worker as { fetch: (r: Request, e: never) => Promise<Response> }).fetch(new Request(`https://portal.example${path}`, init), env);
    const setup = await (await call('/setup', { method: 'POST', body: new URLSearchParams({ key: 'p64-key' }) })).text();
    const addr = setup.match(/value="[^"]*\/([a-f0-9]{40})"/)?.[1];
    const mcp = async (name: string, args: unknown) => { const r = await call('/' + addr, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }); const j = await r.json() as { result: { isError?: boolean; content: { text: string }[]; structuredContent: Record<string, unknown> } }; if (j.result?.isError) throw new Error(j.result.content[0].text); return j.result.structuredContent; };
    await mcp('update_shop', { company: ['Fictional Shop'], terms: 'Terms.' });
    const a = d.alternatives[0], w = d.alternatives[1];
    const pub = await mcp('publish_proposal', { job_id: 'p64', project: 'Fictional kitchen', client: { first: 'Ann', last: 'Example' }, agreement_html: '<p>Agreement</p>', total: a.price, deposit: a.deposit, design: { fingerprint: a.fingerprint, alt_id: a.id, alt_name: a.name } });
    const token = String(pub.url).split('/p/')[1];
    await mcp('update_project_info', { job_id: 'p64', alternatives: [{ id: a.id, name: a.name, ref: a.ref, total: a.price, highlights: ['Painted'], current: true }, { id: w.id, name: w.name, ref: w.ref, total: w.price, highlights: ['Walnut'] }, { id: 'x', name: 'Bad reference', ref: '<b>1234</b>', total: 1, highlights: [] }] });
    const page = await (await call(`/p/${token}`)).text();
    eq('the portal’s priced designs show the same design references as the presentation', `${page.includes(`Design reference ${a.ref}`)}|${page.includes(`Design reference ${w.ref}`)}`, 'true|true');
    eq('…a reference that isn’t one is dropped, not shown', /1234/.test(page), false);
    await call(`/p/${token}/sign`, { method: 'POST', body: new URLSearchParams({ consent: 'on', agree: 'on', name: 'Ann Example', image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' }), redirect: 'manual' });
    eq('…and the signature keeps the fingerprint of the design the presentation showed', String(((await mcp('job_status', { job_id: 'p64' })).signed_design as { fingerprint?: string } | null)?.fingerprint), a.fingerprint);
    globalThis.fetch = was;
  }

  /* ---------- In a test browser: printed, offline, on a phone ---------- */
  {
    const tall = { ...p, render: { ...p.render!, images: p.render!.images.map((i) => ({ ...i, url: png(i.id === 'a-door' ? [200, 190, 170] : [150, 120, 90], i.id === 'a-door' ? 1600 : 1200, i.id === 'a-door' ? 1000 : 1700) })) } } as Project;
    const td = presentationData(tall, plan, new Date(2026, 10, 30));
    const timgs = Object.fromEntries(tall.render!.images.map((i) => [i.id, i.url]));
    const html = packageHtml(td, { images: timgs, elevations: presentationDrawings(tall, td), show: plan.show, shop: ['Fictional Shop'], drawingCss });
    eq('the stand-in pictures carry no metadata', Object.values(timgs).flatMap(imageMetadata).length, 0);
    const dir = mkdtempSync(join(tmpdir(), 'pres64-'));
    const file = join(dir, 'presentation.html');
    writeFileSync(file, html);
    const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const outside: string[] = [];
    await ctx.route('**/*', (r) => { if (/^(file|data|about):/.test(r.request().url())) return r.continue(); outside.push(r.request().url()); return r.abort(); });
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    eq('offline: every picture shows, nothing is fetched', `${await page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))}|${outside.length}`, 'true|0');
    await page.emulateMedia({ media: 'print' });
    // Letter, 0.55" top and 0.7" bottom margins: 9.75" of page, 96 px to the inch
    const tooTall = await page.evaluate(() => [...document.querySelectorAll('figure, .elev svg, .price, .designs')].filter((e) => e.getBoundingClientRect().height > 9.75 * 96).map((e) => e.tagName + '.' + (e as HTMLElement).className).join());
    eq('printed: nothing that can’t be split is taller than a page (pictures, drawings, the price)', tooTall, '');
    const pdf = await page.pdf({ format: 'Letter', printBackground: true, preferCSSPageSize: true });
    writeFileSync(join(dir, 'presentation.pdf'), pdf);
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    const text = execSync(`pdftotext -layout "${join(dir, 'presentation.pdf')}" -`).toString();
    const byPage = text.split('\f');
    eq('the PDF: Letter pages, the cover first with its picture, references and prices', `${pages >= 4}|${/Prepared for Fictional Customer/.test(byPage[0])}|${new RegExp(`Presentation ${td.reference}`).test(byPage[0])}|${/Design reference [0-9A-F]{4}-[0-9A-F]{4}/.test(byPage[0])}`, 'true|true|true|true');
    eq('…each page after the cover: the reference and “Page n of N” in its footer; the cover has none', `${byPage.slice(1).filter((t) => t.trim()).every((t, i) => new RegExp(`Presentation ${td.reference}`).test(t) && new RegExp(`Page ${i + 2} of ${pages}`).test(t))}|${/Page 1 of/.test(byPage[0])}`, 'true|false');
    eq('…its text has nothing internal (costs, labor, margins, suppliers, manufacturing, credentials)', customerFindings(text).map((f) => f.text).join(' | '), '');
    eq('…and not the internal design', /Internal budget option/.test(text), false);
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 390, height: 844 });
    eq('on a phone: nothing scrolls sideways; scope and materials one above the other', `${await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)}|${await page.evaluate(() => { const c = document.querySelector('.cols'); return c ? getComputedStyle(c).gridTemplateColumns.split(' ').length : 0; })}`, 'true|1');
    await page.setViewportSize({ width: 1280, height: 900 });
    eq('on a desktop: scope and materials side by side', await page.evaluate(() => getComputedStyle(document.querySelector('.cols')!).gridTemplateColumns.split(' ').length), 2);
    await browser.close();
  }

  console.log(failed ? `${failed} of ${failed + passed} presentation checks FAILED` : `All ${passed} presentation checks passed`);
  if (failed) process.exit(1);
})();
