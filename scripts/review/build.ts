// Builds the standalone review package in review-build/:
//   Cabinet Studio review.html   the app as published, with fictional samples and a simulated portal
//   Customer portal demo.html    the client's pages on their own, in several states
//   README.md                    what this is, what can be tested, what's simulated, what can't be
// and a zip of the three. The portal states are made by running the real portal worker here (in memory)
// through the same steps a client would take: publish, choose, sign, approve, change orders. Fictional
// data only; nothing is sent anywhere (every outside request is refused while it builds).
//   npm run build:preview && npm run review:build
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { build } from 'esbuild';
import worker from '../../portal/src/worker';
import { samples, NOW } from './samples';
import { quoteDoc, quoteTotals, proposalLines, proposalTitle } from '../../src/model/client';
import { proposalSummary } from '../../src/model/proposal';
import { choicesForProposal, newDecision, choose } from '../../src/model/decisions';
import { designFingerprint } from '../../src/model/revisions';
import { altRef, activeAltId } from '../../src/model/alternatives';
import { jobCustomerSet, setDocument, sheetCss, drawingsOf } from '../../src/drawings/sheets';
import { withChoicesDoc, withClientChoices } from '../../src/ui/Portal';
import { CJC_TERMS } from '../../src/model/terms';
import { presentationData, newPlan, withoutAsides } from '../../src/model/presentation';
import { careFor, DEFAULT_CARE, DEFAULT_WARRANTY } from '../../src/model/showroomText';
import { customerFindings } from '../../src/model/customerSafe';
import type { Project } from '../../src/model/types';
import { ORIGIN, SHOP_KEY, viewerCss } from './runtime';

const OUT = resolve('review-build');
globalThis.fetch = (async (u: unknown) => { throw new TypeError(`No outside requests while building the review package: ${String(u)}`); }) as typeof fetch;

/* ---------- The portal, in memory ---------- */
const kv = new Map<string, { v: string | ArrayBuffer; meta?: unknown }>();
const KV = {
  async get(k: string, t?: string) { const e = kv.get(k); if (!e) return null; if (t === 'arrayBuffer') return typeof e.v === 'string' ? new TextEncoder().encode(e.v).buffer : e.v; const s = typeof e.v === 'string' ? e.v : new TextDecoder().decode(e.v); return t === 'json' ? JSON.parse(s) : s; },
  async getWithMetadata(k: string, t?: string) { const e = kv.get(k); return e ? { value: await KV.get(k, t), metadata: e.meta ?? null } : { value: null, metadata: null }; },
  async put(k: string, v: string | ArrayBuffer, o?: { metadata?: unknown }) { kv.set(k, { v, meta: o?.metadata }); },
  async delete(k: string) { kv.delete(k); },
  async list({ prefix = '' }: { prefix?: string } = {}) { return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: kv.get(name)?.meta })), list_complete: true }; },
};
const env = { PORTAL: KV, SHOP_KEY } as never;
const call = (path: string, init?: RequestInit) => (worker as { fetch: (r: Request, e: never) => Promise<Response> }).fetch(new Request(ORIGIN + path, { ...init, headers: { 'cf-connecting-ip': '198.51.100.7', 'user-agent': 'Review build', ...(init?.headers as Record<string, string> ?? {}) } }), env);
let addr = '';
type St = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const mcp = async (name: string, args: unknown): Promise<St> => {
  const r = await call(`/${addr}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const j = (await r.json()) as { result: { isError?: boolean; content: { text: string }[]; structuredContent: St } };
  if (j.result?.isError) throw new Error(`${name}: ${j.result.content[0].text}`);
  return j.result.structuredContent;
};
const form = (o: Record<string, string>) => ({ method: 'POST', body: new URLSearchParams(o), redirect: 'manual' as const });
const tokenOf = (st: St) => String(st.url).split('/p/')[1];
const rawJob = (id: string) => JSON.parse(kv.get(`job:${id}`)!.v as string) as { selections: { id: string; rev: string }[] };
const revOf = (job: string, sel: string) => rawJob(job).selections.find((x) => x.id === sel)!.rev;

/** A signature: a pen stroke on white (PNG). */
function signature(): string {
  const w = 240, h = 70;
  const raw = Buffer.alloc((w * 3 + 1) * h, 255);
  for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  for (let x = 20; x < 220; x++) { const y = Math.round(35 + 18 * Math.sin(x / 14) * Math.exp(-((x - 120) ** 2) / 9000)); for (let d = -1; d <= 1; d++) raw.fill(30, (y + d) * (w * 3 + 1) + 1 + x * 3, (y + d) * (w * 3 + 1) + 1 + x * 3 + 3); }
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return `data:image/png;base64,${Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
const SIG = signature();
const sign = (tok: string, name: string, extra: Record<string, string> = {}) => call(`/p/${tok}/sign`, form({ consent: 'on', agree: 'on', name, image: SIG, ...extra }));

/** Publish a project's proposal as Cabinet Studio does: the agreement, the price with the client's choices in it, the plain-language summary. */
async function publishProposal(p: Project, jobId: string, extra: Record<string, unknown> = {}) {
  const ch = choicesForProposal(p.decisions ?? []);
  const q = quoteTotals(p);
  const total = q.total + ch.total, deposit = q.deposit + (q.total ? Math.round((ch.total * q.deposit) / q.total) : 0);
  const sm = proposalSummary(p);
  const c = p.client as { first: string; last: string; email: string; address: string; phone: string };
  const st = await mcp('publish_proposal', {
    job_id: jobId, project: proposalTitle(p), client: { first: c.first, last: c.last, email: c.email, address: c.address, phone: c.phone },
    agreement_html: withChoicesDoc(quoteDoc(p, { online: true }), p), total, deposit,
    summary: { areas: sm.areas, materials: sm.materials }, sections: [...proposalLines(p), ...ch.lines].map(({ label, price }) => ({ label, price })), options: sm.options,
    design: { fingerprint: designFingerprint(p), ...(p.alts?.length ? { alt_id: altRef(p).altId, alt_name: altRef(p).altName } : {}) }, selections_included: ch.included, ...extra,
  });
  return st;
}
const selectionsOf = (p: Project) => (p.decisions ?? []).map((d) => ({ id: d.id, title: d.title, required: d.required, ...(d.deadline ? { deadline: d.deadline } : {}), ...(d.affects?.length ? { affects: d.affects } : {}), options: d.options.map((o) => ({ id: o.id, label: o.label, price_delta: o.priceDelta })) }));
async function publishDrawings(p: Project, jobId: string) {
  const sheets = jobCustomerSet(p);
  if (!sheets.length) return null;
  return mcp('publish_drawings', { job_id: jobId, html: setDocument(`Drawings for review: ${p.name}`, sheets, drawingsOf(p).paper), title: 'Drawings for your review', css: sheetCss, sheets: sheets.map((x) => ({ number: x.number, title: x.title, svg: x.svg })), fingerprint: designFingerprint(p), ...(p.alts?.length ? { alt_id: altRef(p).altId, alt_name: altRef(p).altName } : {}) });
}
const linked = (p: Project, jobId: string, st: St, drawn = false): Project => withClientChoices({ ...p, portal: { jobId, url: st.url, status: st as never, checkedAt: NOW, published: { [String(st.version)]: { at: NOW, fingerprint: designFingerprint(p), ...altRef(p) } }, ...(drawn && st.drawings ? { drawingsSent: { [String(st.drawings.version)]: { at: NOW, fingerprint: designFingerprint(p), ...altRef(p) } } } : {}) } }, st as never);

async function seedPortal(projects: Project[]) {
  const setup = await (await call('/setup', { method: 'POST', body: new URLSearchParams({ key: SHOP_KEY }) })).text();
  addr = setup.match(/value="[^"]*\/([a-f0-9]{40})"/)![1];
  await mcp('update_shop', { company: ['CJC Custom Carpentry (review build: fictional)', '1 Example Way, Sampletown'], about: 'A fictional shop profile for the review build.', terms: CJC_TERMS });
  let [ellery, novak, okafor] = projects;
  const jobs: { token: string; name: string; state: string; try: string }[] = [];

  // 1. Ellery: a proposal to sign, the designs priced side by side, a choice made since (holds up signing)
  let st = await publishProposal(ellery, 'ellery-review');
  const te = tokenOf(st);
  await mcp('publish_selections', { job_id: 'ellery-review', selections: selectionsOf(ellery) });
  await mcp('update_project_info', { job_id: 'ellery-review', milestones: [{ label: 'Final measure', date: '2026-12-08' }, { label: 'Shop drawings approved' }, { label: 'Cabinets in production' }, { label: 'Delivery and installation', date: '2027-02-15' }], care: DEFAULT_CARE, warranty: DEFAULT_WARRANTY, alternatives: presentationData(ellery, newPlan(ellery)).alternatives.map((a) => ({ id: a.id, name: a.name, ref: a.ref, total: a.price, highlights: [a.compare.Finish, a.compare.Doors, a.compare.Hardware].filter(Boolean).map(withoutAsides), ...(a.id === activeAltId(ellery) ? { current: true } : {}) })) });
  await call(`/p/${te}/select`, form({ selection: 'dec-paint', option: ellery.decisions![1].options[0].id, rev: revOf('ellery-review', 'dec-paint'), name: 'Morgan Ellery' }));
  await call(`/p/${te}/select`, form({ selection: 'dec-hardware', option: ellery.decisions![0].options[1].id, rev: revOf('ellery-review', 'dec-hardware'), name: 'Morgan Ellery' }));
  st = await mcp('job_status', { job_id: 'ellery-review' });
  ellery = linked(ellery, 'ellery-review', st);
  jobs.push({ token: te, name: 'Ellery residence', state: 'proposal to sign', try: 'Compare the designs priced, make choices (a priced one made after the proposal holds up signing until the shop republishes), try signing.' });

  // 2. Okafor: signed; drawings to approve; a choice changed after it was settled waits for a change order, which is out for review
  okafor = { ...okafor, decisions: [{ ...newDecision('Pulls', ['Satin nickel bar pulls', 'Matte black bar pulls']), id: 'dec-pulls' }, { ...newDecision('Countertop edge', ['Eased', 'Ogee']), id: 'dec-edge' }] };
  okafor.decisions![1].options[1].priceDelta = 240;
  st = await publishProposal(okafor, 'okafor-review');
  const to = tokenOf(st);
  await sign(to, 'Avery Okafor', { pay_by: 'check' });
  await mcp('publish_selections', { job_id: 'okafor-review', selections: selectionsOf(okafor) });
  await call(`/p/${to}/select`, form({ selection: 'dec-pulls', option: okafor.decisions![0].options[0].id, rev: revOf('okafor-review', 'dec-pulls'), name: 'Avery Okafor' }));
  await call(`/p/${to}/select`, form({ selection: 'dec-pulls', option: okafor.decisions![0].options[1].id, rev: revOf('okafor-review', 'dec-pulls'), name: 'Avery Okafor' }));
  await call(`/p/${to}/select`, form({ selection: 'dec-edge', option: okafor.decisions![1].options[1].id, rev: revOf('okafor-review', 'dec-edge'), name: 'Avery Okafor' }));
  await mcp('publish_change_order', { job_id: 'okafor-review', title: 'Your choice: ogee countertop edge', lines: [{ label: 'Countertop edge: Ogee', amount: 240 }], billing: 'final', selections: [{ id: 'dec-edge', option_id: okafor.decisions![1].options[1].id }] });
  await publishDrawings(okafor, 'okafor-review');
  await mcp('update_project_info', { job_id: 'okafor-review', milestones: [{ label: 'Agreement signed', done: true }, { label: 'Shop drawings approved' }, { label: 'Installation', date: '2027-01-12' }], care: DEFAULT_CARE, warranty: DEFAULT_WARRANTY });
  st = await mcp('job_status', { job_id: 'okafor-review' });
  okafor = linked(okafor, 'okafor-review', st, true);
  jobs.push({ token: to, name: 'Okafor vanity', state: 'signed; drawings and a change order to review', try: 'Approve the drawings (the version, design and revision are recorded), review the change order, change a choice and see it wait for a change order.' });

  // 3. Novak: signed; drawings approved; a finish upgrade approved by change order; a comment
  novak = { ...novak, decisions: [{ ...newDecision('Finish', ['Hardwax oil', 'Catalyzed lacquer, satin']), id: 'dec-finish', affects: ['production'] }] };
  novak.decisions![0].options[1].priceDelta = 380;
  st = await publishProposal(novak, 'novak-review');
  const tn = tokenOf(st);
  await sign(tn, 'Riley Novak', { pay_by: 'check' });
  await mcp('publish_selections', { job_id: 'novak-review', selections: selectionsOf(novak) });
  await call(`/p/${tn}/select`, form({ selection: 'dec-finish', option: novak.decisions![0].options[1].id, rev: revOf('novak-review', 'dec-finish'), name: 'Riley Novak' }));
  const co = (await mcp('publish_change_order', { job_id: 'novak-review', title: 'Your choice: catalyzed lacquer', lines: [{ label: 'Finish: catalyzed lacquer instead of hardwax oil', amount: 380 }], billing: 'final', selections: [{ id: 'dec-finish', option_id: novak.decisions![0].options[1].id }] })).change_orders.at(-1);
  await call(`/p/${tn}/change/${co.id}/sign`, form({ consent: 'on', agree: 'on', name: 'Riley Novak', image: SIG }));
  const drawn = await publishDrawings(novak, 'novak-review');
  if (drawn) await call(`/p/${tn}/approve`, form({ version: String(drawn.drawings.version), name: 'Riley Novak', agree: 'on' }));
  await call(`/p/${tn}/comment`, form({ name: 'Riley Novak', text: 'Could the bench be an inch lower? Our chairs sit at 17.', about: 'proposal' }));
  await mcp('update_project_info', { job_id: 'novak-review', milestones: [{ label: 'Agreement signed', done: true }, { label: 'Drawings approved', done: !!drawn }, { label: 'Milling and joinery' }, { label: 'Delivery', date: '2027-01-20' }], care: careFor(novak).care, care_for: careFor(novak).heading, warranty: DEFAULT_WARRANTY });
  st = await mcp('job_status', { job_id: 'novak-review' });
  novak = linked(novak, 'novak-review', st, !!drawn);
  jobs.push({ token: tn, name: 'Novak dining table', state: 'signed; drawings approved; change order approved', try: 'The timeline, care and warranty, the approved change order, the approval on record.' });
  return { projects: [ellery, novak, okafor], jobs };
}

const b64 = (v: string | ArrayBuffer) => (typeof v === 'string' ? v : { b64: Buffer.from(v).toString('base64') });
const kvSnapshot = () => Object.fromEntries([...kv.entries()].map(([k, e]) => [k, { v: b64(e.v), ...(e.meta ? { meta: e.meta } : {}) }]));
/**
 * The build's identity, from git at build time (CS-607): the branch, and how this commit relates to what's
 * deployed. The deployed artifact is recorded here when a release is approved and published; the last one is
 * Cabinet Studio artifact version 316, from main at 1f2f6b1 (docs/audit/phase-6.md).
 */
const DEPLOYED = { artifact: 316, commit: '1f2f6b1' };
const safeJson = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c').replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028').replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
const bundle = async (entry: string) => (await build({ entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, minify: true, legalComments: 'none', logLevel: 'warning' })).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

(async () => {
  const commit = execSync('git rev-parse HEAD').toString().trim();
  const dirty = execSync('git status --porcelain').toString().trim().length > 0;
  const identity = buildIdentity(commit);
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string;
  const built = new Date().toISOString();
  const s = samples();
  const seeded = await seedPortal(s.projects);
  const appHtml = readFileSync('dist-preview/index.html', 'utf8');
  if (!/<head>/i.test(appHtml)) throw new Error('dist-preview/index.html has no <head>: run npm run build:preview first.');
  // Nothing private: no real connector address, key or customer
  const portal = { kv: kvSnapshot(), clock: {} };
  const review = { build: `${commit.slice(0, 12)}-${built}`, commit, version, built, projects: seeded.projects.map((p) => ({ key: p.projectId!, name: p.name, json: JSON.stringify(p) })), shop: s.shop, portal, jobs: seeded.jobs };
  const appJs = await bundle('scripts/review/app.ts');
  // Function replacements: the scripts contain $-patterns a replacement string would expand
  const reviewHtml = appHtml.replace(/<head>/i, () => `<head><script>window.__REVIEW__=${safeJson(review)}</script><script>${appJs}</script>`).replace(/<title>[^<]*<\/title>/i, () => '<title>Cabinet Studio (review build)</title>');
  // Past jobs and real addresses that live in the app's own text are replaced for an outside reviewer, and checked gone
  const scrub = (html: string) => {
    const out = html
      // The painter's fitted rates name the past jobs they came from: kept, without the names
      .replace(/Her rates are fitted to her quotes on [^<"]*?within about 5% of each\./g, () => 'Her rates are fitted to the shop’s past painting quotes, within about 5% of each.')
      // Any real address shown as a form's example becomes a made-up one
      .replace(/placeholder:"[^"@\s]+@[^"\s]+"/g, () => 'placeholder:"you@example.com"');
    if (/Her rates are fitted to her quotes on/.test(out) || /workers\.dev\/[a-f0-9]{40}/.test(out)) throw new Error('Past jobs or a connector address are still in the review build.');
    const emails = new Set((out.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/g) ?? []).filter((e) => !/@([a-z0-9-]+\.)?example(\.(com|test|org))?$/i.test(e) && !/\.(png|jpe?g|svg|js|css|webp)$/i.test(e)));
    if (emails.size) console.log(`note: ${emails.size} email-like strings left in the build: check they aren't real`);
    return out;
  };
  const scrubbed = scrub(reviewHtml);
  const demoJs = await bundle('scripts/review/demo.ts');
  const demo = { commit, build: review.build, portal, jobs: seeded.jobs };
  const demoHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Customer portal demo (review build)</title>
<style>body{margin:0;font:14px/1.45 system-ui,sans-serif;color:#22201c;background:#f6f3ed;display:grid;grid-template-columns:300px 1fr;height:100vh}
aside{padding:16px;overflow:auto;border-right:1px solid #ddd5c6}aside h1{font-size:18px;margin:0 0 4px}aside .muted{color:#6b6457;font-size:12.5px}
#jobs{list-style:none;padding:0;margin:14px 0}#jobs li{margin:0 0 12px}#jobs button{display:block;width:100%;text-align:left;font:inherit;background:#fff;border:1px solid #ddd5c6;border-radius:8px;padding:8px 10px;cursor:pointer}#jobs button.on{border-color:#2b4a3c;box-shadow:0 0 0 1px #2b4a3c inset}#jobs button span{display:block;color:#6b6457;font-size:12.5px}#jobs p{margin:4px 2px 0;font-size:12.5px;color:#4a4439}
${viewerCss}
#viewer{display:flex;flex-direction:column;min-height:0}#reset{font:inherit;border:1px solid #c9c1b2;background:#fff;border-radius:6px;padding:5px 10px;cursor:pointer}
@media (max-width:760px){body{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);height:100dvh}aside{max-height:34vh}#viewer{min-height:0}.rv-phone{display:none}}
</style><script>window.__DEMO__=${safeJson(demo)}</script><script>${demoJs}</script></head><body>
<aside><h1>Customer portal demo</h1><p class="muted">The real portal code running in this page with fictional jobs. Sign, choose, approve and comment: everything stays in this browser. Build ${commit.slice(0, 7)}.</p><ul id="jobs"></ul><button id="reset">Reset the demo</button></aside><main id="viewer"></main></body></html>`;
  // The customer-facing pages read clean (no internal wording) before they're packaged
  for (const j of seeded.jobs) { const f = customerFindings(await (await call(`/p/${j.token}/agreement`)).text()); if (f.length) console.log(`note: ${j.name} agreement:`, f.map((x) => x.text).join(' | ')); }
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, 'Cabinet Studio review.html'), scrubbed);
  writeFileSync(resolve(OUT, 'Customer portal demo.html'), scrub(demoHtml));
  writeFileSync(resolve(OUT, 'README.md'), readme({ commit, dirty, version, built, identity, jobs: seeded.jobs, projects: seeded.projects }));
  writeFileSync(resolve(OUT, 'build-identity.json'), JSON.stringify({ commit, dirty, version, built, ...identity }, null, 1));
  // The same app with 3D turned off by the review flag: every view falls back to its drawing, for browsers without WebGL
  writeFileSync(resolve(OUT, 'Cabinet Studio review (2D, no WebGL).html'), scrubbed.replace(/<head>/i, () => '<head><script>window.__CS_GRAPHICS__="2d"</script>').replace('<title>Cabinet Studio (review build)</title>', '<title>Cabinet Studio (review build, 2D)</title>'));
  console.log(`Review build written to review-build/ (${(scrubbed.length / 1e6).toFixed(1)} MB app, a 2D copy, ${(demoHtml.length / 1e6).toFixed(1)} MB portal demo); run review:package to add the benchmarks, presentations, results and documents, and zip it`);
})();

/** The build's identity, from git at build time (CS-607); DEPLOYED is at the top of the file. */
function buildIdentity(commit: string) {
  const git = (c: string) => { try { return execSync(c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
  const branch = git('git rev-parse --abbrev-ref HEAD') || 'unknown';
  const known = !!git(`git cat-file -t ${DEPLOYED.commit}`);
  const isDeployed = known && commit.startsWith(git(`git rev-parse ${DEPLOYED.commit}`));
  const descends = known && git(`git merge-base --is-ancestor ${DEPLOYED.commit} HEAD && echo yes`) === 'yes';
  const ahead = descends ? Number(git(`git rev-list --count ${DEPLOYED.commit}..HEAD`)) : null;
  const relation = isDeployed ? `the deployed code (artifact version ${DEPLOYED.artifact})`
    : descends ? `not deployed: ${ahead} commit${ahead === 1 ? '' : 's'} after the deployed artifact version ${DEPLOYED.artifact} (${DEPLOYED.commit} on main)`
    : `not deployed; its relation to the deployed artifact version ${DEPLOYED.artifact} (${DEPLOYED.commit}) can't be determined from this repository`;
  return { branch, deployed: DEPLOYED, deployedHere: isDeployed, aheadOfDeployed: ahead, relation };
}

function readme(o: { commit: string; dirty: boolean; version: string; built: string; identity: ReturnType<typeof buildIdentity>; jobs: { name: string; state: string; try: string }[]; projects: Project[] }) {
  return `# Cabinet Studio: independent review build

| | |
|---|---|
| Commit | \`${o.commit}\`${o.dirty ? ' (built with uncommitted changes)' : ''} on branch \`${o.identity.branch}\` |
| Application version | ${o.version} (package.json); this build is ${o.identity.relation} |
| Built | ${o.built} |
| Data | Fictional only. No real customer, job, price, account, credential, connector address or API key is included. |
| Built into the app | The shop's own letterhead (name, logo, business address), its standard terms and conditions, and the app's working pricing defaults are part of the application and appear as they do for the owner. |

## What's in the package

- **Cabinet Studio review.html** is the complete app, with its normal 3D, with fictional samples loaded the first time it opens. It also contains a simulated client portal (the real portal code, running in the page). A bar at the bottom left switches samples, opens the client's pages, and resets everything.
- **Cabinet Studio review (2D, no WebGL).html** is the same app with 3D turned off, for a browser that can't create a WebGL graphics context. Every 3D view shows its plan, elevation or drawing instead, with a note saying why. Cabinets and furniture parts are picked from lists. Everything else (design, estimating, drawings, furniture engineering, presentations, the portal, business, Shop Clock) works the same. "Try 3D" in the note turns 3D back on where the browser can.
- **Customer portal demo.html** is the client's side on its own, with three fictional jobs in different states. You can sign, choose, approve, comment and review change orders.
- **benchmarks/** has ten fictional engineering and estimating benchmarks for independent checking: project files, readable inputs, the app's outputs (CSV and JSON), and customer, shop, installation and furniture engineering drawings. See benchmarks/README.md.
- **presentations/** has representative customer presentation packages: standalone HTML (works offline) and the same printed to PDF.
- **test-results.md** has every automated suite's result for this commit, and what each covers.
- **docs/** has the Phase 6 implementation report and requirement matrix, and the current development work package, issue register, verification register and progress log at this commit.
- **build-identity.json** has the commit, branch, package version and how this build relates to the deployed artifact, read from git when it was built.
- **README.md** is this file.

Open the pages in a current desktop Chrome, Edge or Firefox from a folder on your computer. Everything you do is kept in that browser only. Use **Reset all** (in the app) or **Reset the demo** to start again. Adding \`#reset\` to the address does the same.

## Sample data

| Sample | What it shows |
|---|---|
| ${o.projects[0].name} | A multi-room built-in project: kitchen, pantry, mudroom (lockers, bench, cubbies) and living-room bookcases either side of a fireplace. It has three design alternatives: two cleared for the client and one internal ("Budget option (internal)"), which must never reach the client. Client decisions have prices and deadlines; one is past due and one was made after the proposal went out. It's on the simulated portal as a proposal waiting for signature. |
| ${o.projects[1].name} | Furniture: a walnut dining table with sabre legs, arched aprons, mortise-and-tenon joinery and buttons, and a bench with four-sided tapered legs and dowels. It's signed on the portal: drawings approved, and a finish upgrade approved by a change order. |
| ${o.projects[2].name} | A single-room vanity job, signed, with drawings out for approval, a changed choice waiting for its change order, and that change order out for review. |
| Business records | Shop jobs; two weeks of Shop Clock entries; costs (paid and owed); a supplier purchase; a CNC machine log; a CNC production order for a fictional contractor; a five-month P&L baseline (a sample QuickBooks-style export); an expansion scenario; owner settings; and summaries of eight open and past jobs (sold, lost, completed) for the dashboard, pipeline and sales reports. |
| Furniture library | Three saved furniture designs (a trestle table, a nightstand and a bed) in the Furniture tab. |

## Review workflows that work here

1. **Design:** rooms and alternatives (switch, compare, clear an alternative for the client), cabinets, the 3D model, drawings (customer, shop and installation sets with their checks), cut lists, the part builder, face frames.
2. **Quote and proposal:** pricing per alternative, options, the plain-language proposal, the client's choices priced into it, and the preview of the client's page.
3. **Rendering and presentation:** model renderings (photo and clean, the light presets, composed shots, every alternative from the same view). The presentation set-up (cleared alternatives only), Present mode, and the downloadable package (offline, phone, print to PDF). The text check catches internal wording: try typing "our margin" into the notes.
4. **The client portal (simulated):** publish the proposal and drawings, send choices, the timeline, care and warranty. Then open the client's page from the review bar and act as the client. Back in the app, the Portal panel shows what came back: choices, approvals, what's waiting for a change order, the reconciliation, and when a proposal needs republishing.
5. **Production release:** the Release panel holds the job until the deposit, measurements and design checks are cleared. It also waits for the client's approval of drawings made from this exact revision. Try it on the Okafor sample before and after approving its drawings on the client's page, then change the design and watch the approval stop counting.
6. **Furniture:** the builder (legs, arches, joinery, top attachment), the engineering panel (components, joints, movement, checks, estimated hours against the shop's standards), the engineering drawing set, and the DXF outlines (downloads).
7. **Business:** the Dashboard, Money, Business (baseline, scenarios, owner time and CNC, pipeline, presentation effect), the job's business section, and Shop Clock (clock in and out, entries, the day check). The clock starts in this browser. The "move the clock to the portal" card can be tried; it saves a backup first.

## Simulated integrations

| Integration | In this build |
|---|---|
| CJC Portal (client pages, change orders, Shop Clock on the portal) | **Simulated.** The real portal worker code runs inside the page, against storage in this browser. Links to the client's page open in the built-in viewer. The connector address and key are made up for this build. |
| QuickBooks Online (invoices, payments, the financial reports connector) | **Not connected.** Invoice and payment actions report that QuickBooks isn't reachable, and the portal carries on as it does when QuickBooks is down. The P&L baseline is sample data. |
| Dropbox (client folders, saved copies, photos) | **Not connected.** Opening client folders and saving copies to Dropbox report that Dropbox isn't connected. |
| Gemini Images (AI-enhanced pictures) | **Not connected.** Model renderings work; the AI image requests report that the service isn't connected. |
| Email notifications | **Off.** Nothing is ever sent. |
| claude.ai capabilities (shared database, asking Claude, downloads, asset storage) | **Absent.** The app uses this browser's storage. Downloads use the browser's own download. |

Every request to an outside service is refused by the page itself, so nothing leaves the browser.

## What can't be tested here

- Live QuickBooks, Dropbox, Gemini and email behavior. Real payments, invoices and the read-only financial connector for ChatGPT and Claude.
- The portal's 3D model page: it loads its 3D library from a CDN, so it needs a connection and isn't seeded here. The app's own 3D works offline.
- Multi-device behavior: the shared database across devices, the Shop Clock kiosk on a tablet, and the native iPhone app (widgets, Live Activities, Siri, push), which is built separately on a Mac.
- Real Cloudflare behavior (limits, storage consistency, the Durable Object for the clock across devices).
- GPU rendering speed on real hardware: software rendering in a test browser is much slower.
- Fonts load from Google Fonts when online; offline, the system fonts stand in.

## Known limitations (also in docs/phase-6-report.md)

- In the 2D (no WebGL) copy, photo renders and publishing the 3D model to the client's page need 3D and say so. Cabinets and furniture parts are picked from lists rather than clicked in the view.
- Furniture engineering is geometry and rules of thumb, never an engineering rating. Its hours are shown beside the shop's standards, which set the price.
- Drawing templates cover the paper, which optional customer sheets to include, the title block, standard notes and the furniture disclaimer. Default drawing scales and dimensioning styles aren't template settings yet: views are scaled to fit, as before.
- The internal-wording check is pattern-based: it can miss wording it has no pattern for and can flag ordinary wording, so the owner confirms.
- PDF output is the browser's print (Save as PDF) of the checked package. The PDFs here were printed by a test browser.
- Rendering speed, GPU memory and render cancellation need checking on the owner's own MacBook Air. Software-rendered test runs say nothing about real GPU performance.
- Outside Phase 6 (in the backlog): bookkeeping automation, more financial connectors, the operations connector, marketing and analytics integrations, new production management modules, part tracking and barcodes, remakes, CNC post-processors and commissioning.
`;
}
