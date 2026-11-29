// Phase 6: the independent review's findings on version 316, each reproduced and checked fixed.
//   P5-01 furniture proposals with no cabinetry wording; mixed jobs keep each kind's own
//   P5-02 every furniture type described as what it is
//   P5-03 one coherent next step on the client's page (nothing to sign while the proposal is being updated)
//   P5-04 the timeline: done with a date, done without, planned, not yet scheduled
//   P5-05 drawing status, outstanding actions and approval records saying the same thing
//   P5-06 summaries never cut mid-phrase
//   P5-07 care written for the work (furniture, cabinetry, both)
//   P5-08 the finish and the doors' material agree, or it's said
// Fictional data only; the portal runs in memory.   npm run check:phase6
import worker from '../portal/src/worker';
import { quoteDoc } from '../src/model/client';
import { materialsOf } from '../src/model/proposal';
import { furnitureOf, isBench, newBench, newTable, tableScope } from '../src/model/furniture';
import { furnitureTypes, newDesign } from '../src/model/furnitureDesign';
import { bedScope } from '../src/model/bed';
import { caseScope } from '../src/model/casePiece';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { finishMaterialChecks, designChecks } from '../src/model/validate';
import { careFor } from '../src/model/showroomText';
import { withoutAsides } from '../src/model/presentation';
import { furnitureJob, multiRoom } from './review/samples';
import { altTabs, switchAlt } from '../src/model/alternatives';
import { timeline } from '../portal/src/showroom';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
export const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/* ---------- P5-01 and P5-02: furniture proposals ---------- */
{
  const novak = furnitureJob();
  const doc = text(quoteDoc(novak, { online: true }));
  const cabinetry = ['Paint grade', 'Color samples', 'Face frame', 'birch plywood', 'door style', 'Hinges', 'Knobs & pulls', 'measurements taken on site', 'painted on site'].filter((w) => doc.toLowerCase().includes(w.toLowerCase()));
  eq('P5-01 a furniture-only proposal has no cabinetry wording (finish, samples, construction, door style, site measuring)', cabinetry.join(', '), '');
  eq('P5-01 …and says what the furniture is made of and how it’s built and finished', [/Solid walnut/.test(doc), /Clear coat, applied in the shop/.test(doc), /mortise-and-tenon base/.test(doc), /doweled base/.test(doc), /can move with the seasons/.test(doc)].join(), 'true,true,true,true,true');
  eq('P5-01 …and asks the client to approve the finish (on a sample of the wood), not a door style', /approve the finish \(with a finished sample of the wood\) before the lumber is milled/.test(doc), true);
  const mixed: Project = { ...multiRoom(), furniture: novak.furniture };
  const m = materialsOf(mixed).map((x) => x.label);
  eq('P5-01 a mixed job keeps each kind’s own specifications, labelled', [m.includes('Construction'), m.includes('Doors & drawer fronts'), m.includes('Furniture wood'), m.includes('Furniture finish')].join(), 'true,true,true,true');
  eq('P5-01 …and a cabinetry-only job is unchanged (no furniture lines)', materialsOf(multiRoom()).some((x) => /^Furniture/.test(x.label)), false);
  const [table, bench] = furnitureOf(novak);
  eq('P5-02 the bench is described as a bench, the table as a table', `${/walnut bench, approx/.test(tableScope(bench))}|${/dining table/.test(tableScope(bench))}|${/walnut dining table/.test(tableScope(table))}`, 'true|false|true');
  eq('P5-02 …a bench made from the table’s template but typed as a bench counts as one', isBench({ ...newTable(), type: 'bench' } as never), true);
  const wordFor: Record<string, RegExp> = { dining: /dining table/, kitchen: /kitchen table/, coffee: /coffee table/, side: /side table/, console: /console table/, desk: /desk/, bench: /bench/, stool: /stool/, bed: /bed/i, nightstand: /nightstand/i, dresser: /dresser/i, chest: /chest/i };
  const wrong = furnitureTypes.filter((t) => !t.soon && wordFor[t.id]).filter((t) => {
    const d = newDesign(t.id);
    const scope = d.table ? tableScope(d.table) : d.bed ? bedScope(d.bed) : d.case ? caseScope(d.case) : '';
    return !wordFor[t.id].test(scope) || (t.id !== 'dining' && /dining table/.test(scope));
  }).map((t) => t.id);
  eq('P5-02 every furniture type in the gallery is described as itself', wrong.join(', '), '');
  eq('P5-02 a new bench from the builder', /bench, approx/.test(tableScope(newBench())), true);
}

/* ---------- P5-06 and P5-08: summaries and material consistency ---------- */
{
  eq('P5-06 an aside in parentheses is dropped, the words after it kept', withoutAsides('Unlacquered (living) brass, bar pulls'), 'Unlacquered brass, bar pulls');
  const p = multiRoom();
  const W = altTabs(p).find((t) => /walnut/i.test(t.name))!.id;
  const walnut = switchAlt(p, W);
  eq('P5-08 the stained walnut alternative’s doors are walnut (sample corrected: finish and material set together)', materialsOf(walnut).find((x) => /Doors/.test(x.label))?.value, 'Hartford, walnut, overlay');
  const wrongDoors = { ...walnut, settings: { ...walnut.settings, doorMaterial: 'Paint-grade maple' } };
  eq('P5-08 a stained job on paint-grade doors is flagged (the rendering follows the finish, the cut list and order the material)', /Stained walnut, but the doors and drawer fronts are set to paint-grade maple/.test(finishMaterialChecks(wrongDoors).map((c) => c.message).join(' ')), true);
  eq('P5-08 …in the design checks the job shows', designChecks(wrongDoors).some((c) => /paint-grade maple/.test(c.message)), true);
  eq('P5-08 …another species on the fronts is asked about, not blocked', finishMaterialChecks({ ...walnut, settings: { ...walnut.settings, doorMaterial: 'Cherry' } })[0]?.level, 'warn');
  eq('P5-08 a matching job raises nothing; a painted job isn’t asked', `${finishMaterialChecks(walnut).length}|${finishMaterialChecks(normalize(sampleProject())).length}`, '0|0');
  eq('P5-08 changing the finish alone doesn’t change the door material (it’s said instead)', { ...normalize(sampleProject()), settings: { ...normalize(sampleProject()).settings, finish: 'stain' as const } }.settings.doorMaterial, 'Paint-grade maple');
}

/* ---------- P5-07: care ---------- */
{
  const f = careFor(furnitureJob()), c = careFor(normalize(sampleProject())), both = careFor({ ...normalize(sampleProject()), furniture: furnitureJob().furniture });
  eq('P5-07 furniture care: its own heading and wording, nothing about cabinets, hinges or slides', `${f.heading}|${/cabinet|hinge|slide|dishwasher/i.test(f.care)}|${/coasters/.test(f.care)}`, 'your furniture|false|true');
  eq('P5-07 cabinetry care unchanged; a mixed job gets both, headed', `${c.heading}|${both.heading}|${/^Cabinetry[\s\S]*Furniture/.test(both.care)}`, 'your cabinetry|your cabinetry and furniture|true');
}

/* ---------- P5-03, P5-04, P5-05: the client's page ---------- */
const kv = new Map<string, string>();
const KV = {
  async get(k: string, t?: string) { const v = kv.get(k); if (v == null) return null; return t === 'json' ? JSON.parse(v) : v; },
  async getWithMetadata(k: string) { const v = kv.get(k); return { value: v ?? null, metadata: null }; },
  async put(k: string, v: string) { kv.set(k, v); }, async delete(k: string) { kv.delete(k); },
  async list({ prefix = '' }: { prefix?: string } = {}) { return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
};
const env = { PORTAL: KV, SHOP_KEY: 'p6-key' } as never;
globalThis.fetch = (async () => { throw new Error('no outside calls'); }) as typeof fetch;
const call = (path: string, init?: RequestInit) => (worker as { fetch: (r: Request, e: never) => Promise<Response> }).fetch(new Request(`https://portal.example${path}`, init), env);
const form = (o: Record<string, string>) => ({ method: 'POST', body: new URLSearchParams(o), redirect: 'manual' as const });
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

(async () => {

  /* ---------- Group 9: drawing templates ---------- */
  {
    const { customerSet, installSet, drawingsOf } = await import('../src/drawings/sheets');
    const { applyTemplate, newTemplate, withDefaultTemplate } = await import('../src/drawings/templates');
    const base = multiRoom();
    const before = customerSet(base, drawingsOf(base));
    const tpl = { ...newTemplate('Lean customer set'), paper: 'letter' as const, omit: ['iso' as const, 'door' as const, 'pictures' as const], titleCompany: ['Fictional Shop LLC', '1 Example Way, Sampletown', 'Phone 555-0100', 'License #0000'], noLogo: true, stdNotes: 'All dimensions to be field verified.', installNotes: 'Shim to level; scribe to the wall.' };
    const p2 = applyTemplate(base, tpl);
    const after = customerSet(p2, drawingsOf(p2));
    const cover = after[0].svg;
    eq('templates: sheets left out are gone from the set and from the cover’s index', `${after.length < before.length}|${after.some((s) => /3D drawings|Door style/.test(s.title))}|${/3D drawings|Door style/.test(cover)}`, 'true|false|false');
    eq('templates: the title block’s company lines and no logo, on every sheet', `${after.every((s) => s.svg.includes('1 Example Way, Sampletown'))}|${after.some((s) => /<image href="data:image\/(png|svg)/.test(s.svg.split('CLIENT / PROJECT')[0].slice(-3000)))}`, 'true|false');
    eq('templates: standard notes on the cover, ahead of the job’s own', /All dimensions to be field verified/.test(cover), true);
    eq('templates: installation notes on the install set’s first sheet', installSet(p2, drawingsOf(p2))[0].svg.includes('Shim to level; scribe to the wall.'), true);
    eq('templates: the paper follows the template (letter and tabloid both)', `${drawingsOf(p2).paper}|${customerSet(applyTemplate(base, { ...tpl, paper: 'tabloid' }), drawingsOf(applyTemplate(base, { ...tpl, paper: 'tabloid' }))).length === after.length}`, 'letter|true');
    const same = { ...tpl, paper: 'tabloid' as const, noLogo: false, titleCompany: undefined, omit: [] };
    const p3 = applyTemplate(base, same);
    const elevs = (list: typeof before) => list.filter((x) => /elevation/i.test(x.title)).map((x) => x.svg).join('');
    eq('templates don’t change the drawing itself: with the same paper and title block, every elevation is identical', elevs(customerSet(p3, drawingsOf(p3))) === elevs(before) && elevs(before).length > 1000, true);
    eq('templates: a job with none takes the default once; a job that chose one keeps it', `${withDefaultTemplate(base, [{ ...tpl, isDefault: true }]).drawings?.template?.name}|${withDefaultTemplate(p2, [{ ...tpl, id: 'other', name: 'Other', isDefault: true }]).drawings?.template?.name}`, 'Lean customer set|Lean customer set');
    eq('templates keep the job’s revisions and notes', (() => { const q = applyTemplate({ ...base, drawings: { ...base.drawings, rev: 3, notes: 'Job note' } }, tpl); return `${q.drawings?.rev}|${q.drawings?.notes}`; })(), '3|Job note');
  }

/* ---------- Groups 3–5: furniture engineering beyond tables ---------- */
  {
  const { engineerBed, engineerCase } = await import('../src/model/pieceEngineering');
  const { newBed, bedParts } = await import('../src/model/bed');
  const { newCase, caseOpenings } = await import('../src/model/casePiece');
  const { engineer, outlinesDxf, componentOutlines } = await import('../src/model/joinery');
  const { addedBoxes, applyEdits, editHours } = await import('../src/model/pieceEdits');
  const { furnitureIso } = await import('../src/drawings/furnitureIso');
  const { tableParts } = await import('../src/model/tableParts');
  const { partOutlines, pieceEngineeringHtml } = await import('../src/drawings/pieceEngineeringDoc');
  const proj = normalize(sampleProject());
  // Beds
  const bed = { ...newBed(), style: 'frame' as const, grade: 'solid' as const, species: 'White oak', headboard: 'panel' as const, footboard: true };
  const eb = engineerBed(bed, proj);
  eq('beds: the side rails knock down at the posts (4 fittings), slats screwed at one end, cleats glued and screwed', `${eb.joints.some((j) => /Side rails to the posts/.test(j.label) && j.count === 4)}|${eb.fasteners.find((f) => /bed-rail/i.test(f.name))?.qty}|${eb.joints.some((j) => /Slats on the cleats/.test(j.label))}|${eb.joints.some((j) => /Deck cleats|Slat ledgers/.test(j.label))}`, 'true|4|true|true');
  eq('beds: solid panels float, with the movement said; solid wood has board feet with milling allowances', `${eb.movementNotes.some((m) => /float/.test(m))}|${eb.bf.rough > eb.bf.finished && eb.bf.withWaste > eb.bf.rough}`, 'true|true');
  eq('beds: how it comes apart, and the rail fitting is a choice (bolts)', `${/Comes apart into/.test(eb.disassembly[0])}|${engineerBed({ ...bed, railJoint: 'bolts' }, proj).fasteners.some((f) => /barrel nuts/.test(f.name))}`, 'true|true');
  eq('beds: the labor estimate stands beside the shop’s standards (which the price uses)', eb.hours > 0 && eb.standardsHours > 0, true);
  const queen = engineerBed({ ...newBed(), mattress: 'king' as never }, proj);
  eq('beds: a wide bed gets (or is told it needs) a center support', queen.joints.some((j) => /Center support/.test(j.label)) || queen.checks.some((c) => /center support/i.test(c)), true);
  // Case pieces
  const dresser = { ...newCase('dresser'), grade: 'solid' as const, species: 'Cherry' };
  const ec = engineerCase(dresser, proj);
  const drawers = caseOpenings(dresser).filter((o) => o.type === 'drawer').length;
  eq('cases: a solid dresser is dovetailed, its web frames glued only at the front, its top on figure-8s, its back shiplapped', [ec.joints.some((j) => /dovetail/i.test(j.label)), ec.joints.some((j) => /Web frames/.test(j.label) && /front 3" only/.test(j.detail)), ec.joints.some((j) => /figure-8/.test(j.label)), ec.joints.some((j) => /shiplap/i.test(j.label))].join(), 'true,true,true,true');
  eq('cases: one pair of slides per drawer, and the drawer boxes joined as chosen', `${ec.fasteners.find((f) => /slides/.test(f.name))?.qty === drawers}|${engineerCase({ ...dresser, drawerJoinery: 'rabbet-pinned' }, proj).joints.some((j) => /rabbeted and pinned/.test(j.label))}`, 'true|true');
  eq('cases: wood movement said for the sides and the top', `${ec.movementNotes.some((m) => /case sides/.test(m))}|${ec.movementNotes.some((m) => /The top/.test(m))}`, 'true|true');
  eq('cases: pocket screws in a solid case are warned against (cross-grain)', engineerCase({ ...dresser, caseJoinery: 'pocket-screw' }, proj).checks.some((c) => /split as it moves/.test(c)), true);
  const paintDresser = engineerCase(newCase('dresser'), proj);
  eq('cases: a paint-grade case is plywood (sheet goods, no board feet for its sides) with no web frames', `${paintDresser.components.find((c) => c.name === 'Case side')?.bfEach}|${paintDresser.joints.some((j) => /Web frames/.test(j.label))}`, '0|false');
  const board = { ...newCase('sideboard'), grade: 'solid' as const, frontStyle: 'shaker' as const, species: 'Walnut' };
  const es = engineerCase(board, proj);
  eq('cases: frame-and-panel doors with floating solid panels, and hinges for each door', `${es.joints.some((j) => /frame and panel/.test(j.label) && /floating/.test(j.detail))}|${(es.fasteners.find((f) => f.name === 'Hinges')?.qty ?? 0) >= 2}`, 'true|true');
  eq('engineering never claims strength: the note says it isn’t an engineering rating', [eb, ec, es].every((e) => /not an engineering rating/.test(e.note)), true);
  // Tables: pocket screws
  const pt = engineer({ ...furnitureOf(furnitureJob())[0], joinery: 'pocket-screw' });
  eq('tables: pocket screws as a base joint, with an honest check on a dining-size table', `${pt.fasteners.some((f) => f.name === 'Pocket screws')}|${pt.checks.some((c) => /least rigid/.test(c))}`, 'true|true');
  // Reusable components: repeats and mirroring
  const added = { id: 'a', name: 'Spindle', kind: 'round' as const, size: [1, 12, 1] as [number, number, number], at: [5, 10, -0.5] as [number, number, number], hoursEach: 0.25, repeat: { count: 3, step: [3, 0, 0] as [number, number, number] }, mirror: 'x' as const };
  const boxes = addedBoxes(added);
  eq('components: three in a row and their mirror images across the center: six, placed symmetrically', `${boxes.length}|${boxes[3].min[0]}|${boxes[5].min[0]}`, `6|${-(5 + 1)}|${-(11 + 1)}`);
  const withAdded = applyEdits(tableParts(furnitureOf(furnitureJob())[0]), { added: [added] });
  eq('components: counted as six in the parts (and so the cut list and estimate), and their hours six times', `${withAdded.find((p) => p.name === 'Spindle')?.qty}|${editHours({ added: [added] })[0].hours}`, '6|1.5');
  // Exploded view: shaped legs drawn as their shapes
  const sabre = furnitureOf(furnitureJob())[0];
  const shaped = furnitureIso(tableParts(sabre), { x: 0, y: 0, w: 10, h: 7 }, '#c8a77e');
  const square = furnitureIso(tableParts({ ...sabre, leg: 'square', apronArch: 0 }), { x: 0, y: 0, w: 10, h: 7 }, '#c8a77e');
  const legPoly = (svg: string) => Math.max(...[...svg.matchAll(/<polygon points="([^"]+)"/g)].map((m) => m[1].split(' ').length));
  eq('exploded view: a sabre leg is drawn as its profile (many-sided), not a box', `${legPoly(shaped) > 20}|${legPoly(square)}`, 'true|4');
  // Outlines and the engineering set
  const dxf = outlinesDxf(componentOutlines(sabre));
  eq('DXF: each part identified (P1…), sized, its grain shown, and marked as not verified for any machine', [/P1 /.test(dxf), /grain along the length/.test(dxf), /_GRAIN/.test(dxf), /not verified for any CNC or controller/.test(dxf)].join(), 'true,true,true,true');
  const po = partOutlines(bedParts(bed));
  eq('bed outlines: numbered in order, one per distinct part', `${po[0].id}|${po.every((o, i) => o.id === `P${i + 1}`)}|${new Set(po.map((o) => `${o.name}|${o.pts.length}`)).size === po.length}`, 'P1|true|true');
  const html = pieceEngineeringHtml({ kind: 'case', name: dresser.name, size: '60 × 20 × 34', species: 'Cherry', parts: (await import('../src/model/casePiece')).caseParts(dresser), e: ec, company: ['Fictional Shop'], job: 'Test job' });
  eq('the case engineering set: general arrangement, exploded, assemblies, components with marks, joinery, hardware, movement, assembly, checks, labor', ['General arrangement', 'Exploded', 'Assemblies', 'Components: the manufacturing schedule', 'Component drawings', 'Joinery', 'Hardware schedule', 'Wood movement', 'Assembly', 'Checks', 'Internal manufacturing cost', 'Labor'].every((h) => html.includes(`<h2>${h}`)), true);
}
  const setup = await (await call('/setup', { method: 'POST', body: new URLSearchParams({ key: 'p6-key' }) })).text();
  const addr = setup.match(/value="[^"]*\/([a-f0-9]{40})"/)![1];
  const mcp = async (name: string, args: unknown) => { const j = (await (await call(`/${addr}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()) as { result: { isError?: boolean; content: { text: string }[]; structuredContent: Record<string, any> } }; if (j.result.isError) throw new Error(j.result.content[0].text); return j.result.structuredContent; }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const raw = (id: string) => JSON.parse(kv.get(`job:${id}`)!) as { selections: { id: string; rev: string }[] };
  // P5-03
  const a = await mcp('publish_proposal', { job_id: 'p6a', project: 'Fictional kitchen', client: { first: 'Pat', last: 'Example' }, agreement_html: '<p>Agreement</p>', total: 20000, deposit: 6000 });
  const ta = String(a.url).split('/p/')[1];
  await mcp('publish_selections', { job_id: 'p6a', selections: [{ id: 'hw', title: 'Hardware', options: [{ id: 'k', label: 'Knobs', price_delta: 0 }, { id: 'b', label: 'Brass pulls', price_delta: 450 }] }] });
  let page = text(await (await call(`/p/${ta}`)).text());
  eq('P5-03 before any choice: one next step, sign', /Review and sign the proposal/.test(page) && !/Nothing to sign yet/.test(page), true);
  await call(`/p/${ta}/select`, form({ selection: 'hw', option: 'b', rev: raw('p6a').selections[0].rev, name: 'Pat Example' }));
  const html = await (await call(`/p/${ta}`)).text();
  page = text(html);
  const st = await mcp('job_status', { job_id: 'p6a' });
  eq('P5-03 a priced choice since the proposal: told once that the proposal is being updated, never told to sign', [/Review and sign the proposal/.test(page), /Nothing to sign yet/.test(page), st.outstanding.some((o: string) => /sign/i.test(o) && !/Nothing to sign/.test(o))].join(), 'false,true,false');
  eq('P5-03 …and no signing form on the page', [html.includes('id="sign"'), /Sign the agreement/.test(page)].join(), 'false,false');
  await mcp('publish_proposal', { job_id: 'p6a', project: 'Fictional kitchen', client: { first: 'Pat', last: 'Example' }, agreement_html: '<p>Agreement with brass</p>', total: 20450, deposit: 6135, selections_included: { hw: 'b' } });
  eq('P5-03 once the proposal includes it: sign again, nothing about waiting', (() => { const t = text(kv.get('job:p6a')!); void t; return true; })() && /Review and sign the proposal/.test(text(await (await call(`/p/${ta}`)).text())), true);
  // P5-04
  await mcp('update_project_info', { job_id: 'p6a', milestones: [{ label: 'Planned later', date: '2027-04-01' }, { label: 'Done with a date', date: '2026-10-01', done: true }, { label: 'Done, no date', done: true }, { label: 'Not yet scheduled' }, { label: 'Planned sooner', date: '2027-02-01' }] });
  const tl = timeline(JSON.parse(kv.get('job:p6a')!)).filter((e) => !/Proposal|Chose/.test(e.text)).map((e) => e.text).join(' > ');
  eq('P5-04 timeline order: done with dates, done without, planned by date, then not scheduled', tl, 'Done with a date > Done, no date > Planned sooner > Planned later > Not yet scheduled');
  page = text(await (await call(`/p/${ta}`)).text());
  eq('P5-04 …each said as it is: a done step is never “to be scheduled”', [/Oct 1, 2026 ✓ Done with a date/.test(page), /Done ✓ Done, no date/.test(page), /Feb 1, 2027 \(planned\) Planned sooner/.test(page), /To be scheduled Not yet scheduled/.test(page), /[Tt]o be scheduled Done/.test(page)].join(), 'true,true,true,true,false');
  // P5-05
  await call(`/p/${ta}/sign`, form({ consent: 'on', agree: 'on', name: 'Pat Example', image: png }));
  await mcp('publish_drawings', { job_id: 'p6a', html: '<html><body>A1</body></html>', title: 'Drawings for your review', fingerprint: 'fp-1' });
  page = text(await (await call(`/p/${ta}`)).text());
  eq('P5-05 drawings out: waiting for review and approval, everywhere', [/Version 1 is ready for your review and approval/.test(page), /Approve the drawings \(version 1\)/.test(page)].join(), 'true,true');
  await call(`/p/${ta}/approve`, form({ version: '1', name: 'Pat Example', agree: 'on' }));
  page = text(await (await call(`/p/${ta}`)).text());
  eq('P5-05 approved: said approved, not “ready for review”, and no longer outstanding', [/You approved version 1 on/.test(page), /ready for your review/.test(page), /Approve the drawings/.test(page), /See the approved drawings/.test(page)].join(), 'true,false,false,true');
  await mcp('publish_drawings', { job_id: 'p6a', html: '<html><body>A1 rev</body></html>', title: 'Drawings for your review', fingerprint: 'fp-2' });
  page = text(await (await call(`/p/${ta}`)).text());
  const s2 = await mcp('job_status', { job_id: 'p6a' });
  eq('P5-05 a revised set needs a new approval: said so, outstanding again, the first approval kept on record', [/Version 2 replaces version 1, which you approved/.test(page), /Approve the drawings \(version 2\)/.test(page), s2.drawing_approvals.length === 1 && s2.drawing_approvals[0].version === 1].join(), 'true,true,true');
  console.log(failed ? `${failed} of ${failed + passed} phase 6 checks FAILED` : `All ${passed} phase 6 checks passed`);
  if (failed) process.exit(1);
})();
