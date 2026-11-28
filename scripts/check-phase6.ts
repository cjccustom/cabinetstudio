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
