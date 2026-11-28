// The client's page as a showroom (Phase 5, group 3), run against the worker with an in-memory store:
// formal approval of a drawing set (its version, design alternative and revision fingerprint, who,
// when, from where; once; only the version on the page), the signature keeping the design it was
// signed against, selections (a price change on a signed job waits for a change order), what the
// client still has to do, the timeline, care and warranty, the designs priced, AI pictures labelled,
// one client never reaching another's job, the showroom's records surviving a new version, and the
// page on a phone. Fictional customers; nothing is sent anywhere.   npm run check:portal5
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import worker from '../portal/src/worker';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };

const m = new Map<string, { value: string | ArrayBuffer; metadata?: unknown }>();
const KV = {
  async get(k: string, t?: string) { const v = m.get(k); if (!v) return null; if (t === 'arrayBuffer') return typeof v.value === 'string' ? new TextEncoder().encode(v.value).buffer : v.value; return t === 'json' ? JSON.parse(v.value as string) : v.value; },
  async getWithMetadata(k: string) { const v = m.get(k); return v ? { value: v.value, metadata: v.metadata } : { value: null, metadata: null }; },
  async put(k: string, value: string | ArrayBuffer, o?: { metadata?: unknown }) { m.set(k, { value, metadata: o?.metadata }); },
  async delete(k: string) { m.delete(k); },
  async list({ prefix }: { prefix: string }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
};
const env = { PORTAL: KV, SHOP_KEY: 'showroom-key' } as never;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request) => { throw new Error(`No outside calls in this test: ${String(input)}`); }) as typeof fetch;
const ORIGIN = 'https://portal.example';
const call = (path: string, init?: RequestInit) => (worker as { fetch: (r: Request, e: never) => Promise<Response> }).fetch(new Request(ORIGIN + path, init), env);
type St = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const form = (o: Record<string, string>) => ({ method: 'POST', body: new URLSearchParams(o), redirect: 'manual' as const, headers: { 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'Test phone' } });

(async () => {
  const setup = await (await call('/setup', { method: 'POST', body: new URLSearchParams({ key: 'showroom-key' }) })).text();
  const addr = setup.match(/value="[^"]*\/([a-f0-9]{40})"/)?.[1];
  const mcp = async (name: string, args: unknown): Promise<St> => {
    const r = await call('/' + addr, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    const j = await r.json() as { result: { isError?: boolean; content: { text: string }[]; structuredContent: St } };
    if (j.result?.isError) throw new Error(j.result.content[0].text);
    return j.result.structuredContent;
  };
  await mcp('update_shop', { company: ['Fictional Shop'], terms: 'Terms.' });
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const A = await mcp('publish_proposal', { job_id: 'show-a', project: 'Fictional kitchen', client: { first: 'Ann', last: 'Example' }, agreement_html: '<p>Agreement A</p>', total: 50000, deposit: 15000, design: { fingerprint: 'fp-proposal-a', alt_id: 'alt-2', alt_name: 'Stained walnut' }, renderings: [{ name: 'From the model', data: png }, { name: 'AI-enhanced visualization: the room', data: png, ai: true }] });
  const B = await mcp('publish_proposal', { job_id: 'show-b', project: 'Another fictional job', client: { first: 'Bo', last: 'Sample' }, agreement_html: '<p>Agreement B</p>', total: 20000, deposit: 6000 });
  const ta = String(A.url).split('/p/')[1], tb = String(B.url).split('/p/')[1];
  let page = await (await call(`/p/${ta}`)).text();
  eq('before signing, the page says what’s next: review and sign', /What’s next for you[\s\S]*Review and sign the proposal/.test(page), true);
  eq('an AI picture is labelled on the page; the model rendering isn’t', `${(page.match(/class="ai-label"/g) ?? []).length}|${/AI-enhanced visualization\.<\/b> It may differ from the engineered design/.test(page)}`, '1|true');
  await call(`/p/${ta}/sign`, form({ consent: 'on', agree: 'on', name: 'Ann Example', image: `data:image/png;base64,${png}` }));
  let st = await mcp('job_status', { job_id: 'show-a' });
  eq('the signature keeps the design it was signed against (alternative and revision)', `${!!st.signed}|${st.signed_design?.fingerprint}|${st.signed_design?.altName}`, 'true|fp-proposal-a|Stained walnut');

  // Drawings, and their formal approval
  await mcp('publish_drawings', { job_id: 'show-a', html: '<html><body>Sheet A1</body></html>', title: 'Shop drawings', fingerprint: 'fp-drawings-1', alt_id: 'alt-2', alt_name: 'Stained walnut', sheets: [{ number: 'A1', title: 'Plan', svg: '<svg></svg>' }] });
  page = await (await call(`/p/${ta}/drawings`)).text();
  eq('the drawings page asks for approval, naming the version, the design and its revision', /Approve these drawings[\s\S]*version 1, design “Stained walnut” \(revision fp-drawi\)/.test(page), true);
  const before = JSON.stringify((await mcp('job_status', { job_id: 'show-a' })).drawing_approvals);
  await call(`/p/${tb}/approve`, form({ version: '1', name: 'Bo Sample', agree: 'on' }));
  eq('another client’s link can’t approve this job’s drawings', JSON.stringify((await mcp('job_status', { job_id: 'show-a' })).drawing_approvals), before);
  await call(`/p/${ta}/approve`, form({ version: '1', name: 'Ann Example' }));
  eq('without ticking the approval, nothing is recorded', (await mcp('job_status', { job_id: 'show-a' })).drawing_approvals.length, 0);
  const wrong = await call(`/p/${ta}/approve`, form({ version: '2', name: 'Ann Example', agree: 'on' }));
  eq('approving a version that isn’t on the page: refused, saying why', `${(await mcp('job_status', { job_id: 'show-a' })).drawing_approvals.length}|${/newer|why=/.test(wrong.headers.get('location') ?? '')}`, '0|true');
  await call(`/p/${ta}/approve`, form({ version: '1', name: 'Ann Example', agree: 'on' }));
  await call(`/p/${ta}/approve`, form({ version: '1', name: 'Ann Example', agree: 'on' }));
  st = await mcp('job_status', { job_id: 'show-a' });
  const ap = st.drawing_approvals[0];
  eq('approved once: version, design alternative, revision fingerprint, who, when', `${st.drawing_approvals.length}|${ap.version}|${ap.altName}|${ap.fingerprint}|${ap.name}|${ap.at > 0}`, '1|1|Stained walnut|fp-drawings-1|Ann Example|true');
  const raw = JSON.parse(m.get('job:show-a')!.value as string) as { approvals: { ip: string; ua: string }[] };
  eq('…and from where (kept on the record, not shown back)', `${raw.approvals[0].ip}|${raw.approvals[0].ua}`, '203.0.113.7|Test phone');
  page = await (await call(`/p/${ta}/drawings`)).text();
  eq('the page then shows it approved', /You approved drawing set version 1/.test(page), true);
  await mcp('publish_drawings', { job_id: 'show-a', html: '<html><body>Sheet A1 rev</body></html>', title: 'Shop drawings', fingerprint: 'fp-drawings-2' });
  st = await mcp('job_status', { job_id: 'show-a' });
  eq('a new version needs its own approval; the first stays on record', `${st.drawing_approvals.length}|${st.outstanding.some((o: string) => /Approve the drawings \(version 2\)/.test(o))}`, '1|true');

  // Selections: each choice against the exact options shown
  const revOf = async (tok: string, id: string) => (await (await call(`/p/${tok}`)).text()).match(new RegExp(`id="sel-${id}"[^>]*>[\\s\\S]*?name="rev" value="([^"]+)"`))?.[1] ?? '';
  const pick = async (tok: string, sel: string, option: string, name: string, rev?: string) => call(`/p/${tok}/select`, form({ selection: sel, option, name, rev: rev ?? await revOf(tok, sel) }));
  const made = async (job: string, id: string) => ((await mcp('job_status', { job_id: job })).decisions_made as St[]).find((d) => d.id === id);
  const signCo = (tok: string, id: string) => call(`/p/${tok}/change/${id}/sign`, form({ consent: 'on', agree: 'on', name: 'Ann Example', image: `data:image/png;base64,${png}` }));
  const selsA = (brass: number) => [
    { id: 'paint', title: 'Paint color', required: true, deadline: '2020-01-15', options: [{ id: 'white', label: 'White Dove', price_delta: 0 }, { id: 'gray', label: 'Revere Pewter', price_delta: 0 }] },
    { id: 'hw', title: 'Hardware', required: true, deadline: '2099-01-01', options: [{ id: 'std', label: 'Satin nickel knobs', price_delta: 0 }, { id: 'brass', label: 'Unlacquered brass pulls', price_delta: brass }] },
  ];
  await mcp('publish_selections', { job_id: 'show-a', selections: selsA(450) });
  page = await (await call(`/p/${ta}`)).text();
  eq('choices on the page with deadlines and price changes; a past one marked late', [/Choices to make/.test(page), /adds \$450/.test(page), /Choose: Paint color[\s\S]*past due/.test(page)].join(), 'true,true,true');
  const oldRev = await revOf(ta, 'hw');
  await mcp('publish_selections', { job_id: 'show-a', selections: selsA(500) });
  const stale = await pick(ta, 'hw', 'brass', 'Ann Example', oldRev);
  eq('a choice from a page opened before the shop changed the price: refused, and said where it was made', `${!!(await made('show-a', 'hw'))}|${/sel=hw&why=/.test(stale.headers.get('location') ?? '')}|${/changed since this page was opened/.test(await (await call(`/p/${ta}?sel=hw&why=${encodeURIComponent('The options for “Hardware” changed since this page was opened.')}`)).text())}`, 'false|true|true');
  eq('…and one with no version at all is refused too', (await call(`/p/${ta}/select`, form({ selection: 'hw', option: 'brass', name: 'Ann Example' }))).headers.get('location')?.includes('why='), true);
  await pick(ta, 'hw', 'brass', 'Ann Example');
  let d = await made('show-a', 'hw');
  eq('on a signed job, a choice that changes the price waits for a change order, at the price shown', `${d?.state}|${d?.label}|${d?.priceDelta}`, 'awaiting-change-order|Unlacquered brass pulls|500');
  await pick(ta, 'paint', 'gray', 'Ann Example');
  d = await made('show-a', 'paint');
  eq('…a first choice that doesn’t change the price is confirmed', `${d?.state}|${d?.inForce?.label}`, 'confirmed|Revere Pewter');
  await pick(ta, 'paint', 'white', 'Ann Example');
  d = await made('show-a', 'paint');
  eq('…changing a settled choice, even at no change in price, waits for a change order; what was settled stays in force', `${d?.state}|${d?.inForce?.label}`, 'awaiting-change-order|Revere Pewter');
  await pick(tb, 'paint', 'white', 'Bo Sample');
  eq('another client’s link can’t make this job’s choices', (await made('show-a', 'paint'))?.optionId, 'white');
  st = await mcp('job_status', { job_id: 'show-a' });
  eq('reconciliation: both choices are waiting with no change order sent', st.selections_reconciliation.selections.filter((x: St) => /none sent/.test(x.problem ?? '')).length, 2);

  // Change orders for choices
  let threw = '';
  try { await mcp('publish_change_order', { job_id: 'show-a', title: 'Hardware', lines: [{ label: 'Knobs', amount: 0 }], selections: [{ id: 'hw', option_id: 'std' }] }); } catch (e) { threw = (e as Error).message; }
  eq('a change order for a choice the client didn’t make is refused', /now “Unlacquered brass pulls”/.test(threw), true);
  const co1 = (await mcp('publish_change_order', { job_id: 'show-a', title: 'Brass pulls', lines: [{ label: 'Unlacquered brass pulls', amount: 500 }], selections: [{ id: 'hw', option_id: 'brass' }] })).change_orders.at(-1);
  await pick(ta, 'hw', 'std', 'Ann Example');
  const refused = await signCo(ta, co1.id);
  st = await mcp('job_status', { job_id: 'show-a' });
  eq('the client changed the choice after the change order went out: it can’t be signed', `${refused.status}|${!!st.change_orders.find((c: St) => c.id === co1.id).approved}|${/has changed since this change order was made/.test(await refused.text())}`, '409|false|true');
  await mcp('void_change_order', { job_id: 'show-a', id: co1.id });
  await pick(ta, 'hw', 'brass', 'Ann Example');
  const co2 = (await mcp('publish_change_order', { job_id: 'show-a', title: 'Brass pulls', lines: [{ label: 'Unlacquered brass pulls', amount: 500 }], selections: [{ id: 'hw', option_id: 'brass' }] })).change_orders.at(-1);
  eq('…while the change order waits, the signed agreement stands', (await made('show-a', 'hw'))?.state, 'awaiting-change-order');
  await signCo(ta, co2.id);
  d = await made('show-a', 'hw');
  eq('signing the change order puts the choice in force, at the price in it', `${d?.state}|${d?.inForce?.label}|${d?.inForce?.priceDelta}|${d?.changeOrder?.number}`, `in-change-order|Unlacquered brass pulls|500|${co2.number}`);
  const co3 = (await mcp('publish_change_order', { job_id: 'show-a', title: 'Paint', lines: [{ label: 'White Dove instead of Revere Pewter', amount: 100 }], selections: [{ id: 'paint', option_id: 'white' }] })).change_orders.at(-1);
  st = await mcp('job_status', { job_id: 'show-a' });
  eq('reconciliation: a change order whose amount isn’t the price change of its choices is flagged; one that is, isn’t', JSON.stringify(st.selections_reconciliation.changeOrders.map((c: St) => [c.number, !!c.problem])), JSON.stringify([[co2.number, false], [co3.number, true]]));
  await pick(ta, 'hw', 'std', 'Ann Example');
  d = await made('show-a', 'hw');
  eq('changing a choice approved by a change order needs another one (a credit here); the approved one stays in force', `${d?.state}|${d?.inForce?.label}|${st.selections_reconciliation ? 'ok' : ''}`, 'awaiting-change-order|Unlacquered brass pulls|ok');
  page = await (await call(`/p/${ta}`)).text();
  eq('…and the page says the agreement stands until then', /takes effect only once you approve the change order[\s\S]*Until then your agreement stands as signed/.test(page), true);
  await mcp('publish_selections', { job_id: 'show-a', selections: [selsA(650)[1]] });
  const rawA = JSON.parse(m.get('job:show-a')!.value as string) as { selections: { id: string; settled?: { priceDelta: number; label: string }; history?: { label: string; priceDelta: number }[] }[]; retiredSelections?: { id: string; settled?: { label: string } }[] };
  const hwRaw = rawA.selections.find((x) => x.id === 'hw')!;
  eq('the shop raises the price later: what was approved keeps its price; every earlier choice is kept', `${hwRaw.settled?.priceDelta}|${hwRaw.history?.filter((h) => h.label === 'Unlacquered brass pulls').length! >= 2}`, '500|true');
  eq('a selection taken off the page keeps its choices on record', rawA.retiredSelections?.find((x) => x.id === 'paint')?.settled?.label, 'Revere Pewter');

  // Before signing: the choices have to be in the proposal signed
  await mcp('publish_selections', { job_id: 'show-b', selections: [{ id: 'island', title: 'Island top', options: [{ id: 'maple', label: 'Maple', price_delta: 0 }, { id: 'wood', label: 'Walnut', price_delta: 1200 }] }, { id: 'knob', title: 'Knobs', options: [{ id: 'k1', label: 'Round', price_delta: 0 }] }] });
  await pick(tb, 'island', 'wood', 'Bo Sample');
  await pick(tb, 'knob', 'k1', 'Bo Sample');
  st = await mcp('job_status', { job_id: 'show-b' });
  eq('before signing, a priced choice waits for a proposal that includes it', `${st.decisions_made.find((x: St) => x.id === 'island').state}|${st.proposal_needs_update.map((x: St) => x.id).join()}`, 'pending-proposal|island');
  const early = await call(`/p/${tb}/sign`, form({ consent: 'on', agree: 'on', name: 'Bo Sample', image: `data:image/png;base64,${png}` }));
  eq('…signing the proposal without it is refused, saying why', `${early.status}|${!!(await mcp('job_status', { job_id: 'show-b' })).signed}|${/isn’t in this proposal yet/.test(await early.text())}`, '409|false|true');
  await mcp('publish_proposal', { job_id: 'show-b', project: 'Another fictional job', client: { first: 'Bo', last: 'Sample' }, agreement_html: '<p>Agreement B with the walnut top</p>', total: 21200, deposit: 6360, selections_included: { island: 'wood' } });
  eq('…once a proposal includes it, nothing is waiting', (await mcp('job_status', { job_id: 'show-b' })).proposal_needs_update.length, 0);
  await call(`/p/${tb}/sign`, form({ consent: 'on', agree: 'on', name: 'Bo Sample', image: `data:image/png;base64,${png}` }));
  st = await mcp('job_status', { job_id: 'show-b' });
  eq('signed: the choices it includes (and a no-cost one) are part of the agreement', `${!!st.signed}|${st.decisions_made.map((x: St) => `${x.id}:${x.state}`).join()}`, 'true|island:in-agreement,knob:in-agreement');

  // Drawing approvals feed the release to production
  {
    const { drawingApproval } = await import('../src/model/release');
    const { designFingerprint } = await import('../src/model/revisions');
    const { sampleProject } = await import('../src/model/defaults');
    const p0 = sampleProject();
    const fp = designFingerprint(p0);
    const withSt = (s: object, rel?: object) => ({ ...p0, portal: { jobId: 'x', status: { drawings: { version: 2, publishedAt: 1, title: 'x' }, ...s } }, ...(rel ? { release: { depositDate: '', depositAmount: 0, measured: {}, accepted: {}, ...rel } } : {}) }) as unknown as typeof p0;
    eq('release: drawings on the client’s page and no approval: held', drawingApproval(withSt({ drawing_approvals: [] })).ok, false);
    eq('…an approval of an earlier revision doesn’t count', drawingApproval(withSt({ drawing_approvals: [{ version: 1, fingerprint: 'older', name: 'A', at: 1 }] })).problem.includes('earlier one'), true);
    eq('…an approval of this revision does', drawingApproval(withSt({ drawing_approvals: [{ version: 2, fingerprint: fp, name: 'A', at: 1 }] })).ok, true);
    eq('…as does one recorded on paper for this revision and the set on the page, but not for another revision', `${drawingApproval(withSt({}, { clientApproval: { at: 1, by: 'A', how: 'on paper', fingerprint: fp, drawingVersion: 2 } })).ok}|${drawingApproval(withSt({}, { clientApproval: { at: 1, by: 'A', how: 'on paper', fingerprint: 'older', drawingVersion: 2 } })).ok}`, 'true|false');
    // CS-609: an approval doesn't carry over to a newer drawing set, on the page or on paper
    eq('…an approval of an earlier set of this revision doesn’t count, on the page or on paper', `${drawingApproval(withSt({ drawing_approvals: [{ version: 1, fingerprint: fp, name: 'A', at: 1 }] })).ok}|${drawingApproval(withSt({}, { clientApproval: { at: 1, by: 'A', how: 'on paper', fingerprint: fp, drawingVersion: 1 } })).ok}`, 'false|false');
  }

  // Timeline, care and warranty, the designs priced
  await mcp('update_project_info', { job_id: 'show-a', milestones: [{ label: 'Installation', date: '2027-03-01' }, { label: 'Walk-through' }], care: 'Wipe with a damp cloth.', warranty: 'Workmanship as in your terms.', alternatives: [{ id: 'alt-1', name: 'Painted', total: 46000, highlights: ['Painted maple'] }, { id: 'alt-2', name: 'Stained walnut', total: 50000, highlights: ['Walnut'], current: true }] });
  page = await (await call(`/p/${ta}`)).text();
  eq('the timeline: what happened and what’s planned, in order', [/Timeline/.test(page), /Agreement signed by Ann Example/.test(page), /Drawings version 1 approved by Ann Example/.test(page), /Installation/.test(page)].join(), 'true,true,true,true');
  eq('care and warranty, once signed', /Care and warranty[\s\S]*Wipe with a damp cloth/.test(page), true);
  eq('the designs priced, the proposed one marked', /The designs we priced[\s\S]*Stained walnut[\s\S]*\(this proposal\)/.test(page), true);
  const pageB = await (await call(`/p/${tb}`)).text();
  eq('job B’s page shows none of job A', [/Ann Example/, /Stained walnut/, /Wipe with a damp cloth/, /Unlacquered brass/].some((re) => re.test(pageB)), false);
  eq('care and warranty aren’t shown before signing', /Care and warranty/.test(pageB), false);
  eq('an unknown link: not found', (await call('/p/not-a-real-token-at-all')).status, 404);

  // A new proposal version: the showroom's records carry over
  await mcp('publish_proposal', { job_id: 'show-a', project: 'Fictional kitchen', client: { first: 'Ann', last: 'Example' }, agreement_html: '<p>Agreement A, v2</p>', total: 51000, deposit: 15300, replace_signed: true, keep_renderings: true });
  st = await mcp('job_status', { job_id: 'show-a' });
  eq('a new version keeps the approvals, the choices and the timeline', `${st.drawing_approvals.length}|${st.decisions_made.length}|${/Installation/.test(await (await call(`/p/${ta}`)).text())}`, '1|1|true');

  // On a phone
  globalThis.fetch = realFetch;
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const ph = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mcp('publish_proposal', { job_id: 'show-c', project: 'Phone check', client: { first: 'Cy', last: 'Test' }, agreement_html: '<p>Agreement C</p>', total: 9000, deposit: 2700 });
  await mcp('publish_selections', { job_id: 'show-c', selections: [{ id: 'paint', title: 'Paint color with a rather long name to wrap on a small screen', options: [{ id: 'a', label: 'A long option label that should wrap rather than push the page sideways', price_delta: 1250 }] }] });
  await mcp('update_project_info', { job_id: 'show-c', milestones: [{ label: 'Installation', date: '2027-03-01' }], alternatives: [{ id: '1', name: 'Design A', total: 9000, highlights: ['Painted'] }, { id: '2', name: 'Design B', total: 11000, highlights: ['Stained'] }] });
  const tc = String((await mcp('job_status', { job_id: 'show-c' })).url).split('/p/')[1];
  await ph.setContent(await (await call(`/p/${tc}`)).text());
  eq('on a phone: nothing scrolls sideways', await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  eq('…and the choice buttons are big enough to tap', Math.min(...await ph.$$eval('.sel button, .sel input[type=radio]', (els) => els.map((e) => (e as HTMLElement).getBoundingClientRect().height))) >= 16, true);
  await browser.close();

  console.log(failed ? `${failed} of ${failed + passed} showroom checks FAILED` : `All ${passed} showroom checks passed`);
  if (failed) process.exit(1);
})();
