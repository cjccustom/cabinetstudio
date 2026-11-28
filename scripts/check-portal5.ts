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

  // Selections
  await mcp('publish_selections', { job_id: 'show-a', selections: [
    { id: 'paint', title: 'Paint color', required: true, deadline: '2020-01-15', options: [{ id: 'white', label: 'White Dove', price_delta: 0 }, { id: 'gray', label: 'Revere Pewter', price_delta: 0 }] },
    { id: 'hw', title: 'Hardware', required: true, deadline: '2099-01-01', options: [{ id: 'std', label: 'Satin nickel knobs', price_delta: 0 }, { id: 'brass', label: 'Unlacquered brass pulls', price_delta: 450 }] },
  ] });
  page = await (await call(`/p/${ta}`)).text();
  eq('choices on the page with deadlines and price changes; a past one marked late', [/Choices to make/.test(page), /adds \$450/.test(page), /Choose: Paint color[\s\S]*past due/.test(page)].join(), 'true,true,true');
  await call(`/p/${ta}/select`, form({ selection: 'hw', option: 'brass', name: 'Ann Example' }));
  st = await mcp('job_status', { job_id: 'show-a' });
  eq('on a signed job, a choice that changes the price waits for a change order', JSON.stringify(st.decisions_made.map((d: St) => [d.id, d.optionId, d.awaitingChangeOrder])), JSON.stringify([['hw', 'brass', true]]));
  await call(`/p/${ta}/select`, form({ selection: 'paint', option: 'gray', name: 'Ann Example' }));
  eq('…one that doesn’t change the price is simply recorded', (await mcp('job_status', { job_id: 'show-a' })).decisions_made.find((d: St) => d.id === 'paint').awaitingChangeOrder, false);
  await call(`/p/${tb}/select`, form({ selection: 'paint', option: 'white', name: 'Bo Sample' }));
  eq('another client’s link can’t make this job’s choices', (await mcp('job_status', { job_id: 'show-a' })).decisions_made.find((d: St) => d.id === 'paint').optionId, 'gray');
  await mcp('publish_selections', { job_id: 'show-b', selections: [{ id: 'island', title: 'Island top', options: [{ id: 'wood', label: 'Walnut', price_delta: 1200 }] }] });
  await call(`/p/${tb}/select`, form({ selection: 'island', option: 'wood', name: 'Bo Sample' }));
  eq('before signing, a priced choice is just the choice (the proposal is what they sign)', (await mcp('job_status', { job_id: 'show-b' })).decisions_made[0].awaitingChangeOrder, false);
  await mcp('publish_selections', { job_id: 'show-a', selections: [{ id: 'hw', title: 'Hardware', options: [{ id: 'std', label: 'Satin nickel knobs', price_delta: 0 }, { id: 'brass', label: 'Unlacquered brass pulls', price_delta: 450 }] }] });
  eq('sending the choices again keeps what’s been chosen', (await mcp('job_status', { job_id: 'show-a' })).decisions_made[0]?.optionId, 'brass');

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
