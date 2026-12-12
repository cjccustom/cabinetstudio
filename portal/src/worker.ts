// CJC client portal: one Cloudflare Worker.
//   /p/<token>...      a client's private project page (no login: the link is the key)
//   /<shop code>       the shop's connector for Cabinet Studio (MCP), at an address worked out
//                      from the SHOP_KEY secret, like the Gemini connector
//   /                  setup page
//   /qb                connecting QuickBooks Online (and /qb/callback, where Intuit returns)
//   /dropbox           connecting Dropbox, for photos from the phone (and /dropbox/callback)
//   /legal/...         the end-user agreement and privacy pages Intuit asks an app to have
//   /clock             the Shop Clock kiosk (kiosk.ts), and /clock/api/<method> for paired devices (clockDO.ts)
//   /fin, /fin/<token> the read-only financial reports connector for an AI (fin.ts)
//   /cal/<code>.ics    Cody's private appointment calendar, for his iPhone to subscribe to
// Setup in Cloudflare: a KV namespace bound as PORTAL, and a Secret named SHOP_KEY; for
// QuickBooks, Secrets QB_CLIENT_ID and QB_CLIENT_SECRET (and QB_ENV = sandbox to test first);
// for photos, Secrets DBX_APP_KEY and DBX_APP_SECRET; for an email when a client comments, a
// Secret RESEND_API_KEY (resend.com) and the contact email in Portal settings (MAIL_FROM optional).
import { type DrawingSheets, type Env, type Job, type PortalComment, type Shop, type ShopDoc, type ChangeOrder, adjustedTotal, approvedChanges, b64ToBytes, getJob, getShop, jobByToken, putJob, putShop, randomToken, sha256, signedTotals, canSeeDesign, hasProposal, isDraft } from './store';
import { agreementPage, changeOrderPage, receiptPage, clientName, drawingsPage, esc, modelPage, projectPage, simplePage } from './pages';
import { canCancel, cancelDeadline, easternYmd } from './cancel';
import { calendar, deleteAppt, feedCode, listAppts, saveAppt, apptLabel, type Appointment } from './calendar';
import { dbxChunk, dbxConnectUrl, dbxDisconnect, dbxFinish, dbxFindFolders, dbxReadRevision, dbxReady, dbxRedirect, dbxRevisions, dbxSaveText, dbxUpload, dbxWhere, getDbx } from './dbx';
import { finAdmin, finConnector, recatReview } from './fin';
import { approveDrawings, changeOrderOutdated, choicesNotInProposal, choose, linkChangeOrder, outstanding, putSelections, reconcile, settleAtSigning, settleChangeOrder, sr } from './showroom';
import { ShopClock, clockApi, clockCall, listDevices, pairCode, revokeDevice } from './clockDO';
import { kioskIcon, kioskManifest, kioskPage, kioskSw } from './kiosk';
import { apnsReady } from './apns';
export { ShopClock };
export { RecatLedger } from './recatDO';
import { connectUrl, disconnect, finishConnect, getConn, getQbSettings, listItems, makeInvoice, putQbSettings, qbReady, recordPayment, refreshInvoice, type QbInvoice } from './qb';

const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer', 'content-security-policy': "frame-ancestors 'none'", 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' } });
/** Add headers (a session cookie) to a page made by setupPage. */
const withHeaders = (r: Response, h: [string, string][] = []) => { for (const [k, v] of h) r.headers.append(k, v); return r; };
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

export default {
  async fetch(request: Request, env0: Env, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    // Keys pasted into Cloudflare often carry a stray space or line break: trim every text setting
    const env = Object.fromEntries(Object.entries(env0).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as unknown as Env;
    // Dropbox app keys pasted on the setup page (kept in KV) when they aren't Cloudflare secrets
    if (env.PORTAL && !(env.DBX_APP_KEY && env.DBX_APP_SECRET)) {
      const a = (await env.PORTAL.get('dbxapp', 'json')) as { key?: string; secret?: string } | null;
      if (a?.key && a.secret) { env.DBX_APP_KEY = a.key; env.DBX_APP_SECRET = a.secret; }
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (!env.PORTAL) return setupPage('Almost there', '<p>The portal is running, but its storage isn’t connected. In Cloudflare open this worker’s <b>Settings → Bindings</b>, add a <b>KV namespace</b> binding named <code>PORTAL</code> (create a namespace called <b>cjc-portal</b> if you don’t have one), then reload this page.</p>');
    const m = path.match(/^\/p\/([A-Za-z0-9_-]+)(?:\/(img|doc|visit)\/([A-Za-z0-9_-]+)(?:\.ics)?|\/(agreement|sign|cancel|drawings|comment|model|model\.glb|approve|select))?$/);
    if (m) return client(request, env, m[1], m[2] ?? m[4] ?? '', m[3] ?? '');
    const rc = path.match(/^\/p\/([A-Za-z0-9_-]+)\/receipt\/([A-Za-z0-9_-]+)$/);
    if (rc) {
      const job = await jobByToken(env, rc[1]);
      const inv = job?.invoices?.find((i) => i.id === rc[2] && i.balance < i.amount);
      if (!job || !inv) return html(simplePage('Receipt not found', 'There’s no payment on record here yet. Contact CJC Custom Carpentry if you have questions.', await getShop(env)), 404);
      return html(receiptPage(job, inv, await getShop(env)));
    }
    const co = path.match(/^\/p\/([A-Za-z0-9_-]+)\/change\/([A-Za-z0-9_-]+)(?:\/(sign|decline))?$/);
    if (co) return changeOrder(request, env, co[1], co[2], co[3] ?? '');
    const key = String(env.SHOP_KEY || '').trim();
    const cal = path.match(/^\/cal\/([a-f0-9]{32})\.ics$/);
    // Rotating the key: the new one (SHOP_KEY_NEXT) works alongside the current one until it replaces it
    const next = String(env.SHOP_KEY_NEXT || '').trim();
    const keys = [key, next].filter(Boolean);
    // The finance pages' owner sign-in (RC2: a short session, ownerSession.ts, instead of the key in each page)
    const ownerAuth = { keys, keyMatches: async (pasted: string) => !!pasted && keys.length > 0 && (await Promise.all(keys.map(shopCode))).includes(await shopCode(pasted)) };
    if (cal) {
      if (!keys.length || !(await Promise.all(keys.map(feedCode))).includes(cal[1])) return new Response('Not found', { status: 404 });
      const since = new Date(Date.now() - 90 * 864e5).toISOString();
      // Cancelled ones drop off the phone
      const appts = (await listAppts(env)).filter((a) => a.start >= since && !a.cancelled);
      return new Response(calendar(appts, 'CJC Jobs'), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store' } });
    }
    if (path === '/' || path === '/setup') return setup(request, url, key, next);
    // A one-time link from the connector (no SHOP_KEY to paste): good for 15 minutes, once
    if (path === '/qb/start' || path === '/dropbox/start') {
      const t = url.searchParams.get('t') || '';
      const which = path.startsWith('/qb') ? 'qb' : 'dbx';
      const exp = t ? Number(await env.PORTAL.get(`${which}link:${t}`, 'json')) : 0;
      if (!exp || exp < Date.now()) return setupPage('That link has expired', '<p>Ask Claude (or Cabinet Studio) for a new connect link; each one works once, for 15 minutes.</p>');
      // No Dropbox app keys yet: paste them here (the link stays good until they're saved)
      if (which === 'dbx' && !dbxReady(env)) {
        if (request.method === 'POST') {
          const f = await request.formData();
          const k = String(f.get('app_key') || '').trim(), sec = String(f.get('app_secret') || '').trim();
          if (!/^[a-z0-9]{10,20}$/i.test(k) || !/^[a-z0-9]{10,20}$/i.test(sec)) return setupPage('Those don’t look right', '<p>Copy the <b>App key</b> and <b>App secret</b> from your Dropbox app’s Settings page (the secret appears after you click <b>Show</b>).</p>' + dbxKeysForm(t, url));
          await env.PORTAL.put('dbxapp', JSON.stringify({ key: k, secret: sec }));
          env.DBX_APP_KEY = k; env.DBX_APP_SECRET = sec;
        } else return setupPage('Connect Dropbox for photos', dbxKeysForm(t, url));
      }
      await env.PORTAL.delete(`${which}link:${t}`);
      if (which === 'qb') { if (!qbReady(env)) return setupPage('QuickBooks isn’t set up', '<p>The QuickBooks keys aren’t in the portal yet.</p>'); return Response.redirect(await connectUrl(env, url.origin), 302); }
      if (!dbxReady(env)) return setupPage('Dropbox isn’t set up', '<p>The Dropbox keys aren’t in the portal yet.</p>');
      return Response.redirect(await dbxConnectUrl(env, url.origin), 302);
    }
    // The Shop Clock: the kiosk page (anyone can load it; it does nothing until the device is paired) and its API
    if (path === '/clock') return new Response(kioskPage(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff' } });
    if (path === '/clock/manifest.webmanifest') return new Response(kioskManifest(), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'max-age=3600' } });
    if (path === '/clock/sw.js') return new Response(kioskSw, { headers: { 'content-type': 'text/javascript', 'cache-control': 'no-cache', 'service-worker-allowed': '/clock' } });
    if (path === '/clock/icon-180.png' || path === '/clock/icon-512.png') return new Response(kioskIcon(path.includes('512') ? 512 : 180), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=86400' } });
    const ck = path.match(/^\/clock\/api\/([a-zA-Z]+)$/);
    if (ck) return clockApi(request, env, ck[1], ctx ? (p) => ctx.waitUntil(p) : undefined);
    // The read-only financial reports connector, apart from this one (portal/src/fin.ts)
    if (path === '/fin/review') {
      const pg = await recatReview(request, env, ownerAuth);
      return withHeaders(setupPage(pg.title, pg.body), pg.headers);
    }
    const fin = path.match(/^\/fin\/([A-Za-z0-9_-]+)$/);
    if (fin) return finConnector(request, env, fin[1]);
    if (path === '/fin') {
      const pg = await finAdmin(request, env, url, ownerAuth);
      return withHeaders(setupPage(pg.title, pg.body), pg.headers);
    }
    if (path === '/qb' || path === '/qb/connect' || path === '/qb/callback') return qbPage(request, env, url, key, path);
    if (path === '/dropbox' || path === '/dropbox/callback') return dbxPage(request, env, url, key, path);
    if (path === '/legal/eula' || path === '/legal/privacy') return html(legalPage(path.endsWith('eula')));
    // A Home Screen shortcut for Cabinet Studio: Safari won't keep a claude.ai address for one, so it
    // keeps this one, which goes straight on to the app (it's private on claude.ai: sign in there)
    if (path === '/studio') return html(studioPage());
    const codes = await Promise.all(keys.map(shopCode));
    let p = path;
    try { p = decodeURIComponent(p); } catch { /* leave it */ }
    if (!codes.length || !codes.some((c) => p === `/${c}`)) return new Response('Not found', { status: 404 });
    if (request.method === 'GET') return new Response('CJC client portal connector is running.\n', { headers: { 'content-type': 'text/plain' } });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    let msg: unknown;
    try { msg = await request.json(); } catch { return json(rpcErr(null, -32700, 'Parse error')); }
    if (Array.isArray(msg)) {
      const out = (await Promise.all(msg.map((x) => rpc(x, env, url)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202 });
    }
    const res = await rpc(msg, env, url);
    return res ? json(res) : new Response(null, { status: 202 });
  },
};

/* ---------- The client's side ---------- */

async function client(request: Request, env: Env, token: string, what: string, id: string): Promise<Response> {
  const job = await jobByToken(env, token);
  const shop = await getShop(env);
  if (!job) return html(simplePage('Link not found', 'This project link isn’t active. Contact CJC Custom Carpentry for a new one.', shop), 404);
  if (what === 'img' || what === 'doc') {
    const key = what === 'img' ? `img:${job.jobId}:${id}` : `doc:${id}`;
    const known = what === 'img' ? job.renderings.some((r) => r.id === id) : shop.docs.some((d) => d.id === id);
    const got = known ? await env.PORTAL.getWithMetadata(key, 'arrayBuffer') : { value: null, metadata: null };
    if (!got.value) return new Response('Not found', { status: 404 });
    const meta = (got.metadata ?? {}) as { mimeType?: string };
    return new Response(got.value, { headers: { 'content-type': meta.mimeType || 'application/octet-stream', 'cache-control': 'private, max-age=3600', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' } });
  }
  if (what === 'visit') {
    const a = (await listAppts(env)).find((x) => x.id === id && x.jobId === job.jobId && x.share && !x.cancelled);
    if (!a) return new Response('Not found', { status: 404 });
    return new Response(calendar([a], shop.company[0] || 'CJC Custom Carpentry', true, shop.company[0] || 'CJC Custom Carpentry'), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="${apptLabel[a.kind]}.ics"`, 'cache-control': 'no-store' } });
  }
  if (what === 'agreement') { await freshInvoices(env, job, 5 * 60e3); return html(agreementPage(job, shop)); }
  if (what === 'drawings') {
    const set = canSeeDesign(job) && job.drawings ? ((await env.PORTAL.get(`dwg:${job.jobId}`, 'arrayBuffer')) as ArrayBuffer | null) : null;
    if (!set) return html(simplePage('Drawings aren’t ready yet', 'Your drawings will appear here once they’re ready for your review.', shop), 404);
    const doc = new TextDecoder().decode(set);
    // A draft says so on every printed page too
    if (new URL(request.url).searchParams.has('print')) return html(isDraft(job) ? doc.replace(/<body([^>]*)>/i, `<body$1><div style="position:fixed;top:0;left:0;right:0;z-index:9;text-align:center;font:600 13px system-ui,sans-serif;color:#9a3412;background:#fff7ed;border-bottom:1px solid #fdba74;padding:4px">DRAFT for discussion · not for construction · no price yet</div>`) : doc);
    const split = (await env.PORTAL.get(`dwgs:${job.jobId}`, 'json')) as DrawingSheets | null;
    return html(drawingsPage(job, shop, token, doc, new URL(request.url).searchParams.has('sent'), split, new URL(request.url).searchParams.get('why') ?? ''));
  }
  if (what === 'model' || what === 'model.glb') {
    const ok = canSeeDesign(job) && job.model;
    if (what === 'model.glb') {
      const glb = ok ? ((await env.PORTAL.get(`glb:${job.jobId}`, 'arrayBuffer')) as ArrayBuffer | null) : null;
      if (!glb) return new Response('Not found', { status: 404 });
      return new Response(glb, { headers: { 'content-type': 'model/gltf-binary', 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff' } });
    }
    if (!ok) return html(simplePage('The 3D model isn’t ready yet', 'It will appear here with your drawings.', shop), 404);
    return html(modelPage(job, shop, token, new URL(request.url).searchParams.has('sent')));
  }
  if (what === 'comment' && request.method === 'POST') {
    const f = await request.formData();
    const text = String(f.get('text') || '').trim().slice(0, 2000);
    const about = String(f.get('about') || 'proposal').trim().slice(0, 80) || 'proposal';
    const back = about.startsWith('model') ? `/p/${token}/model?sent#comments` : about.startsWith('drawings') ? `/p/${token}/drawings?sent#comments` : `/p/${token}?sent#comments`;
    if (text && (job.comments?.length ?? 0) < 300) {
      // Only a note sent from a sheet carries a mark; empty fields are no mark at all
      const num = (k: string) => { const raw = String(f.get(k) ?? '').trim(); const v = raw ? Number(raw) : NaN; return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : NaN; };
      const sheet = String(f.get('sheet_i') ?? '').trim() ? Number(f.get('sheet_i')) : NaN;
      const mark = Number.isInteger(sheet) && sheet >= 0 && [num('mx'), num('my'), num('mw'), num('mh')].every((v) => !Number.isNaN(v)) ? { sheet, x: num('mx'), y: num('my'), w: num('mw'), h: num('mh') } : undefined;
      // A spot on the 3D model: three finite numbers
      const p3 = ['px', 'py', 'pz'].map((k) => Number(String(f.get(k) ?? '').trim() || NaN));
      const pin = about.startsWith('model') && p3.every((v) => Number.isFinite(v) && Math.abs(v) < 1e5) ? (p3 as [number, number, number]) : undefined;
      // Picks from the 3D page's options: only short strings in the known places
      let picks: PortalComment['picks'];
      try {
        const raw = JSON.parse(String(f.get('picks') || 'null')) as Record<string, Record<string, unknown>> | null;
        const str = (v: unknown, n = 80) => (typeof v === 'string' ? v.slice(0, n) : '');
        if (raw && typeof raw === 'object' && about.startsWith('model')) {
          const k: NonNullable<PortalComment['picks']> = {};
          if (raw.door && str(raw.door.id)) k.door = { id: str(raw.door.id, 40), name: str(raw.door.name) };
          if (raw.paint && str(raw.paint.code)) k.paint = { code: str(raw.paint.code, 20), name: str(raw.paint.name), hex: /^#[0-9a-f]{6}$/i.test(str(raw.paint.hex)) ? str(raw.paint.hex) : '#ffffff' };
          if (raw.hardware && str(raw.hardware.v)) k.hardware = { v: str(raw.hardware.v, 20), label: str(raw.hardware.label) };
          if (k.door || k.paint || k.hardware) picks = k;
        }
      } catch { /* no picks */ }
      const c: PortalComment = { id: randomToken(8), at: Date.now(), from: 'client', name: String(f.get('name') || '').trim().slice(0, 80) || clientName(job), text, about, ...(mark ? { mark } : {}), ...(pin ? { pin } : {}), ...(picks ? { picks } : {}) };
      job.comments = [...(job.comments ?? []), c];
      await putJob(env, job);
      try { await notify(env, shop, job, c, new URL(request.url)); } catch { /* the comment is saved; email is a nicety */ }
    }
    return Response.redirect(new URL(back, request.url).href, 303);
  }
  const ip = request.headers.get('cf-connecting-ip') || '';
  // A formal approval of the drawing set: its version, the design it was made from, who, when, from where
  if (what === 'approve' && request.method === 'POST') {
    const f = await request.formData();
    if (!f.get('agree')) return Response.redirect(new URL(`/p/${token}/drawings#approve`, request.url).href, 303);
    const r = approveDrawings(job, { version: Number(f.get('version')), name: String(f.get('name') || ''), ip, ua: request.headers.get('user-agent') || '' });
    if (r.ok) await putJob(env, job);
    return Response.redirect(new URL(`/p/${token}/drawings${r.ok ? '' : `?why=${encodeURIComponent(r.why ?? '')}`}#approve`, request.url).href, 303);
  }
  // A selection: on a signed job, a price change waits for a change order
  if (what === 'select' && request.method === 'POST') {
    const f = await request.formData();
    const sel = String(f.get('selection') || '');
    const r = choose(job, { selectionId: sel, optionId: String(f.get('option') || ''), rev: String(f.get('rev') || ''), name: String(f.get('name') || ''), ip });
    if (r.ok) { await putJob(env, job); try { await notify(env, shop, job, { id: randomToken(8), at: Date.now(), from: 'client', name: String(f.get('name') || '').slice(0, 80) || clientName(job), text: `Made a choice: ${sr(job).selections?.find((x) => x.id === sel)?.title ?? ''}${r.awaitingChangeOrder ? ' (changes the price: needs a change order)' : ''}`, about: 'selection' }, new URL(request.url)); } catch { /* saved; email is a nicety */ } }
    return Response.redirect(new URL(`/p/${token}${r.ok ? '' : `?sel=${encodeURIComponent(sel)}&why=${encodeURIComponent(r.why ?? '')}`}#sel-${encodeURIComponent(sel)}`, request.url).href, 303);
  }
  if (what === 'sign' && request.method === 'POST') {
    if (job.signature || job.cancelled || !hasProposal(job)) return Response.redirect(new URL(`/p/${token}`, request.url).href, 303);
    const f = await request.formData();
    const name = String(f.get('name') || '').trim().slice(0, 120);
    const image = String(f.get('image') || '');
    if (!name || f.get('consent') !== 'on' || f.get('agree') !== 'on' || !/^data:image\/png;base64,/.test(image) || image.length > 400_000) {
      return html(projectPage(job, shop, token, 'Please check both boxes, type your name and sign in the box.'), 400);
    }
    // Every choice made has to be in the proposal being signed
    const notIn = choicesNotInProposal(job);
    if (notIn.length) return html(projectPage(job, shop, token, `Your ${notIn.length === 1 ? `choice for ${notIn[0].title} isn’t` : `choices for ${notIn.map((x) => x.title).join(', ')} aren’t`} in this proposal yet. We’ll send an updated proposal that includes ${notIn.length === 1 ? 'it' : 'them'}; please sign that one.`), 409);
    // How they'll pay, when paying by check or bank transfer takes a discount off the listed (card) price
    const pay = job.proposal.pay;
    const payBy = pay ? (f.get('pay_by') === 'check' ? 'check' : f.get('pay_by') === 'card' ? 'card' : null) : null;
    if (pay && !payBy) return html(projectPage(job, shop, token, 'Please choose how you’ll pay: by check or bank transfer, or by card.'), 400);
    // Options ticked on the page add to the total; the deposit keeps the proposal's share of it
    const picked = (job.proposal.options ?? []).filter((o) => f.get(`opt_${o.id}`) === 'on');
    // Every item an option: at least one has to be chosen
    if (job.proposal.pick && !picked.length) return html(projectPage(job, shop, token, 'Please tick at least one item you’d like before signing.'), 400);
    const byCheck = !!pay && payBy === 'check';
    const base = byCheck ? pay!.checkTotal : job.proposal.total;
    const baseDep = byCheck ? pay!.checkDeposit : job.proposal.deposit;
    // Several items ticked together: the exact price of doing them together, when the proposal gives one
    const combo = picked.length > 1 ? (byCheck ? job.proposal.pick?.checkCombos : job.proposal.pick?.combos)?.[picked.map((o) => o.id).sort().join('+')] : undefined;
    const total = combo ?? base + picked.reduce((t, o) => t + (byCheck ? pay!.optionCheck?.[o.id] ?? Math.round(o.price * (1 - pay!.discount)) : o.price), 0);
    const share = job.proposal.pick ? job.proposal.pick.share : base ? baseDep / base : 0.3;
    job.signature = {
      name, image, at: Date.now(), ip, ua: (request.headers.get('user-agent') || '').slice(0, 200), hash: job.proposal.hash, version: job.proposal.version, consent: true,
      ...(job.proposal.options?.length || pay ? { options: picked.map((o) => o.id), total, deposit: picked.length ? depositFor(picked, total, share, job.proposal.pick ? 0 : base) : baseDep } : {}),
      ...(payBy ? { payBy } : {}),
      ...(sr(job).proposalDesign ? { design: sr(job).proposalDesign } : {}),
    };
    settleAtSigning(job, job.proposal.version);
    await putJob(env, job);
    await autoDeposit(env, job);
    await saveSignedCopy(env, job, shop);
    return Response.redirect(new URL(`/p/${token}/agreement`, request.url).href, 303);
  }
  if (what === 'cancel' && request.method === 'POST') {
    const s = job.signature;
    if (s && !job.cancelled && canCancel(s.at)) {
      const f = await request.formData();
      if (String(f.get('name') || '').trim()) { job.cancelled = { at: Date.now(), ip }; await putJob(env, job); }
    }
    return Response.redirect(new URL(`/p/${token}`, request.url).href, 303);
  }
  // A visit: keep the last 50 view times for the shop, and catch up on any open invoice
  job.views = [...(job.views ?? []), Date.now()].slice(-50);
  await freshInvoices(env, job, 5 * 60e3);
  await putJob(env, job);
  const q = new URL(request.url).searchParams;
  return html(projectPage(job, shop, token, '', await visitsFor(env, job.jobId), q.has('sent'), q.get('sel') && q.get('why') ? { id: q.get('sel')!, why: q.get('why')!.slice(0, 300) } : undefined));
}

/** A change order's page: read it, then approve (sign) or decline. */
async function changeOrder(request: Request, env: Env, token: string, id: string, what: string): Promise<Response> {
  const job = await jobByToken(env, token);
  const shop = await getShop(env);
  const c = job?.changeOrders?.find((x) => x.id === id && !x.voided);
  if (!job || !c || !job.signature || job.cancelled) return html(simplePage('Change order not found', 'This change order isn’t available. Contact CJC Custom Carpentry if you have questions.', shop), 404);
  const here = new URL(`/p/${token}/change/${c.id}`, request.url).href;
  const open = !c.signature && !c.declined;
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (what === 'sign' && request.method === 'POST') {
    if (!open) return Response.redirect(here, 303);
    const f = await request.formData();
    const name = String(f.get('name') || '').trim().slice(0, 120);
    const image = String(f.get('image') || '');
    if (!name || f.get('consent') !== 'on' || f.get('agree') !== 'on' || !/^data:image\/png;base64,/.test(image) || image.length > 400_000) {
      return html(changeOrderPage(job, c, shop, token, 'Please check both boxes, type your name and sign in the box.'), 400);
    }
    // A change order for a choice the client has changed since: not this one
    const outdated = changeOrderOutdated(job, c.id);
    if (outdated) return html(changeOrderPage(job, c, shop, token, `Your choice for ${outdated.title} has changed since this change order was made. We’ll send an updated one for the choice you made.`), 409);
    c.signature = { name, image, at: Date.now(), ip, ua: (request.headers.get('user-agent') || '').slice(0, 200) };
    settleChangeOrder(job, c.id);
    await putJob(env, job);
    await autoChangeInvoice(env, job, c);
    await saveSignedChange(env, job, c, shop, token);
    try { await mail(env, shop, `${name} approved change order ${c.number} on ${job.project}`, `Change order ${c.number}: ${c.title}\n${c.amount >= 0 ? 'Adds' : 'Credits'} $${Math.abs(c.amount).toLocaleString('en-US')}. Contract total now $${adjustedTotal(job).toLocaleString('en-US')}.\n\n${here}`); } catch { /* signed; email is a nicety */ }
    return Response.redirect(here, 303);
  }
  if (what === 'decline' && request.method === 'POST') {
    if (!open) return Response.redirect(here, 303);
    const f = await request.formData();
    const reason = String(f.get('reason') || '').trim().slice(0, 1000);
    c.declined = { at: Date.now(), ...(reason ? { reason } : {}) };
    await putJob(env, job);
    try { await mail(env, shop, `Change order ${c.number} on ${job.project} was declined`, `Change order ${c.number}: ${c.title}${reason ? `\n\nTheir note: ${reason}` : ''}\n\n${here}`); } catch { /* saved */ }
    return Response.redirect(here, 303);
  }
  return html(changeOrderPage(job, c, shop, token));
}

/** An approved change order billed on its own, when QuickBooks is connected and invoices go out automatically. */
async function autoChangeInvoice(env: Env, job: Job, c: ChangeOrder) {
  if (c.billing !== 'now' || !(c.amount > 0) || c.invoiceId || !qbReady(env)) return;
  const [conn, s] = [await getConn(env), await getQbSettings(env)];
  if (!conn || !s.autoDeposit) return;
  try { await billChange(env, job, c); } catch (e) { job.invoiceError = `Change order ${c.number}: ${String((e as Error).message || e).slice(0, 280)}`; }
  await putJob(env, job);
}
async function billChange(env: Env, job: Job, c: ChangeOrder) {
  const inv = await makeInvoice(env, job, 'change', c.amount, `Change order ${c.number} on ${job.project}: ${c.title}. Approved ${new Date(c.signature!.at).toLocaleDateString('en-US', { timeZone: 'America/New_York' })}.`, `${job.jobId}:co:${c.id}`);
  job.invoices = [...(job.invoices ?? []), inv];
  c.invoiceId = inv.id;
}

/** Email the shop, when an email service is set up. */
async function mail(env: Env, shop: Shop, subject: string, text: string) {
  const key = String(env.RESEND_API_KEY || '').trim();
  const to = shop.contactEmail?.trim();
  if (!key || !to) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM?.trim() || 'CJC Portal <onboarding@resend.dev>', to: [to], subject, text }),
  });
}

/** The client's upcoming visits shown on their page. */
const visitsFor = async (env: Env, jobId: string): Promise<Appointment[]> => {
  const now = new Date(Date.now() - 2 * 3600e3).toISOString();
  return (await listAppts(env)).filter((a) => a.jobId === jobId && a.share && !a.cancelled && a.start >= now);
};

/** Email Cody about a new comment, when an email service is set up (Resend: RESEND_API_KEY, and the shop's contact email). */
async function notify(env: Env, shop: Shop, job: Job, c: PortalComment, url: URL) {
  const key = String(env.RESEND_API_KEY || '').trim();
  const to = shop.contactEmail?.trim();
  if (!key || !to) return;
  const link = `${url.origin}/p/${job.token}${c.about.startsWith('model') ? '/model' : c.about.startsWith('drawings') ? '/drawings' : ''}`;
  await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM?.trim() || 'CJC Portal <onboarding@resend.dev>', to: [to], subject: `${c.name} commented on ${job.project}`, text: `${c.name} wrote about the ${c.about}:\n\n${c.text}\n\nTheir page: ${link}\nAnswer from Cabinet Studio (Clients → Client portal).` }),
  });
}

/** The deposit invoice, made and sent when the client signs (when QuickBooks is connected and that's switched on). */
/** The client's Dropbox folder as it is now: found by its id after it moves between stages, else the path it was published with. */
async function jobFolder(env: Env, job: Job, folder?: string): Promise<string | null> {
  if (folder) return folder;
  if (job.dropbox?.id) { const here = await dbxWhere(env, job.dropbox.id); if (here) return here; }
  if (job.dropbox?.path) return job.dropbox.path;
  // Published before the app sent its folder: the client's "Last, First" folder among the jobs, if there's
  // exactly one outside Completed (old finished jobs with the same name stay out of it)
  const { last, first } = job.client;
  if (!last || !first) return null;
  const found = (await dbxFindFolders(env, '/CJC/Jobs', `${last.trim()}, ${first.trim()}`)).filter((f) => !/\/Completed\//i.test(f.path));
  if (found.length !== 1) return null;
  job.dropbox = found[0];
  return found[0].path;
}

/** A signed agreement not in Dropbox yet (signed before saving was added, or Dropbox was down): try again, at most hourly. */
async function catchUpSignedCopy(env: Env, job: Job) {
  if (!job.signature || job.cancelled) return;
  const s = job.signedSaved;
  if (s?.path && s.version === job.signature.version) return;
  if (s?.error && s.version === job.signature.version && Date.now() - s.at < 3600e3) return;
  if (!(await getDbx(env))) return;
  await saveSignedCopy(env, job, await getShop(env));
}
const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]/g, '-').trim();

/**
 * The signed agreement (scope, price, terms, Notice of Cancellation and the signature) saved into the
 * client's Dropbox folder as a file to print or keep. Best effort: signing never waits on Dropbox
 * failing, and what happened is kept on the job for the shop to see.
 */
async function saveSignedCopy(env: Env, job: Job, shop: Shop, folder?: string): Promise<Job['signedSaved']> {
  const s = job.signature;
  if (!s) throw new Error('This agreement isn’t signed.');
  let result: NonNullable<Job['signedSaved']>;
  try {
    const where = await jobFolder(env, job, folder);
    if (!where) throw new Error('No Dropbox folder for this job yet (publish it again from Cabinet Studio, or give a folder).');
    const name = `Signed agreement v${s.version} - ${fileSafe(s.name)} ${easternYmd(s.at)}.html`;
    const up = await dbxUpload(env, where, name, new TextEncoder().encode(agreementPage(job, shop)));
    result = { at: Date.now(), version: s.version, path: up.path };
  } catch (e) {
    result = { at: Date.now(), version: s.version, error: (e as Error).message.slice(0, 300) };
  }
  job.signedSaved = result;
  await putJob(env, job);
  return result;
}

/** An approved change order saved beside the agreement, the same way. */
async function saveSignedChange(env: Env, job: Job, c: ChangeOrder, shop: Shop, token: string, folder?: string): Promise<string> {
  try {
    const where = await jobFolder(env, job, folder);
    if (!where || !c.signature) return '';
    const up = await dbxUpload(env, where, `Change order ${c.number} signed - ${fileSafe(c.signature.name)} ${easternYmd(c.signature.at)}.html`, new TextEncoder().encode(changeOrderPage(job, c, shop, token)));
    return up.path;
  } catch { return ''; }
}

async function autoDeposit(env: Env, job: Job) {
  if (!qbReady(env) || !(signedTotals(job).deposit > 0) || job.invoices?.some((i) => i.kind === 'deposit')) return;
  const [conn, s] = [await getConn(env), await getQbSettings(env)];
  if (!conn || !s.autoDeposit) return;
  try {
    const inv = await makeInvoice(env, job, 'deposit', signedTotals(job).deposit, depositLine(job), `${job.jobId}:dep:v${job.proposal.version}`);
    job.invoices = [...(job.invoices ?? []), inv];
    job.invoiceError = undefined;
  } catch (e) {
    job.invoiceError = String((e as Error).message || e).slice(0, 300);
  }
  await putJob(env, job);
}
const depositLine = (j: Job) => {
  const t = signedTotals(j);
  const opts = (j.proposal.options ?? []).filter((o) => j.signature?.options?.includes(o.id)).map((o) => o.label);
  return `Deposit (${Math.round((t.deposit / (t.total || 1)) * 100)}%) on ${j.project}, per the signed agreement (version ${j.proposal.version})${opts.length ? ` with ${opts.join(', ')}` : ''}. Project total $${t.total.toLocaleString('en-US')}.`;
};

/** Bring unpaid invoices up to date with QuickBooks, at most every `age` ms. */
async function freshInvoices(env: Env, job: Job, age: number) {
  const open = (job.invoices ?? []).filter((i) => i.balance > 0 && Date.now() - i.checkedAt > age);
  if (!open.length || !(await getConn(env))) return;
  for (const inv of open) await refreshInvoice(env, inv).catch(() => undefined);
  await putJob(env, job);
}

/* ---------- QuickBooks connection ---------- */

async function qbPage(request: Request, env: Env, url: URL, key: string, path: string): Promise<Response> {
  if (!qbReady(env)) {
    return setupPage('Connect QuickBooks', `<p>First make an app at <b>developer.intuit.com</b> (it’s free), then add its keys to this worker as <b>Secrets</b> in <b>Settings → Variables and Secrets</b>: <code>QB_CLIENT_ID</code> and <code>QB_CLIENT_SECRET</code>. In the Intuit app, add this Redirect URI:</p><input readonly value="${url.origin}/qb/callback" onclick="this.select()"><p>Then reload this page.</p>`);
  }
  if (path === '/qb/callback') {
    try {
      const name = await finishConnect(env, url);
      return setupPage('QuickBooks connected', `<p>The portal is connected to <b>${esc(name)}</b>${String(env.QB_ENV).toLowerCase() === 'sandbox' ? ' (Intuit’s test company)' : ''}. Go back to Cabinet Studio and pick the product/service for invoices under <b>Portal settings → QuickBooks</b>.</p>`);
    } catch (e) {
      return setupPage('QuickBooks didn’t connect', `<p>${esc((e as Error).message)}</p><p><a href="/qb">Try again</a></p>`);
    }
  }
  if (request.method === 'POST') {
    const f = await request.formData();
    const pasted = String(f.get('key') || '').trim();
    if (!key || !pasted || (await shopCode(pasted)) !== (await shopCode(key))) return setupPage('That key doesn’t match', '<p>Paste the same SHOP_KEY you saved in Cloudflare.</p>' + qbForm());
    if (f.get('action') === 'disconnect') { await disconnect(env); return setupPage('QuickBooks disconnected', '<p>The portal no longer has access to QuickBooks. Invoices already made stay in QuickBooks.</p><p><a href="/qb">Connect again</a></p>'); }
    return Response.redirect(await connectUrl(env, url.origin), 302);
  }
  const conn = await getConn(env);
  return setupPage('QuickBooks', `<p>${conn ? `Connected to <b>${esc(conn.companyName || 'your company')}</b> since ${esc(new Date(conn.connectedAt).toLocaleDateString('en-US'))}.` : 'Not connected yet.'}${String(env.QB_ENV).toLowerCase() === 'sandbox' ? ' <b>Test mode</b> (QB_ENV is sandbox).' : ''}</p><p>Paste your SHOP_KEY to ${conn ? 'reconnect or disconnect' : 'connect'}. QuickBooks then asks you to sign in and pick the company.</p>${qbForm(!!conn)}`);
}
const qbForm = (connected = false) => `<form method="post" action="/qb"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><p><button name="action" value="connect">${connected ? 'Reconnect' : 'Connect to QuickBooks'}</button>${connected ? ' <button name="action" value="disconnect" style="background:#8a2a1e">Disconnect</button>' : ''}</p></form>`;

/* ---------- Dropbox connection (photos) ---------- */

async function dbxPage(request: Request, env: Env, url: URL, key: string, path: string): Promise<Response> {
  if (!dbxReady(env)) {
    return setupPage('Connect Dropbox', `<p>First make an app at <b>dropbox.com/developers</b> (Create app → Scoped access → Full Dropbox), give it the <b>files.content.write</b> permission, then add its keys to this worker as <b>Secrets</b> in <b>Settings → Variables and Secrets</b>: <code>DBX_APP_KEY</code> and <code>DBX_APP_SECRET</code>. In the Dropbox app's Settings, add this Redirect URI:</p><input readonly value="${dbxRedirect(url.origin)}" onclick="this.select()"><p>Then reload this page.</p>`);
  }
  if (path === '/dropbox/callback') {
    try {
      const c = await dbxFinish(env, url);
      return setupPage('Dropbox connected', `<p>The portal can now save photos into <b>${esc(c.name || 'your')}</b>${c.name ? '’s' : ''} Dropbox${c.email ? ` (${esc(c.email)})` : ''}. Go back to Cabinet Studio and take a photo from a client's page.</p>`);
    } catch (e) {
      return setupPage('Dropbox didn’t connect', `<p>${esc((e as Error).message)}</p><p><a href="/dropbox">Try again</a></p>`);
    }
  }
  if (request.method === 'POST') {
    const f = await request.formData();
    const pasted = String(f.get('key') || '').trim();
    if (!key || !pasted || (await shopCode(pasted)) !== (await shopCode(key))) return setupPage('That key doesn’t match', '<p>Paste the same SHOP_KEY you saved in Cloudflare.</p>' + dbxForm());
    if (f.get('action') === 'disconnect') { await dbxDisconnect(env); return setupPage('Dropbox disconnected', '<p>The portal can no longer save to Dropbox. Photos already saved stay where they are.</p><p><a href="/dropbox">Connect again</a></p>'); }
    return Response.redirect(await dbxConnectUrl(env, url.origin), 302);
  }
  const conn = await getDbx(env);
  return setupPage('Dropbox', `<p>${conn ? `Connected to <b>${esc(conn.name || 'your Dropbox')}</b>${conn.email ? ` (${esc(conn.email)})` : ''} since ${esc(new Date(conn.connectedAt).toLocaleDateString('en-US'))}.` : 'Not connected yet.'}</p><p>The portal uses it only to save photos you take in Cabinet Studio into the client's folder. Paste your SHOP_KEY to ${conn ? 'reconnect or disconnect' : 'connect'}; Dropbox then asks you to sign in and allow it.</p>${dbxForm(!!conn)}`);
}
/** Paste the Dropbox app's keys (from a one-time link), with the steps to make the app. */
const dbxKeysForm = (t: string, url: URL) => `<ol>
<li>Open <a href="https://www.dropbox.com/developers/apps/create" target="_blank" rel="noopener">dropbox.com/developers/apps/create</a> and sign in.</li>
<li>Choose <b>Scoped access</b>, then <b>Full Dropbox</b>, name it <b>CJC Portal</b> (or any name), and click <b>Create app</b>.</li>
<li>Open the <b>Permissions</b> tab, tick <b>files.content.write</b>, and click <b>Submit</b> at the bottom.</li>
<li>Back on the <b>Settings</b> tab, under <b>OAuth 2 → Redirect URIs</b>, paste this and click <b>Add</b>:<br><input readonly value="${dbxRedirect(url.origin)}" onclick="this.select()"></li>
<li>On the same page, copy the <b>App key</b> and the <b>App secret</b> (click <b>Show</b>) into the boxes below.</li>
</ol>
<form method="post" action="/dropbox/start?t=${t}"><input name="app_key" placeholder="App key" autocomplete="off" required><input name="app_secret" type="password" placeholder="App secret" autocomplete="off" required><p><button>Save and connect Dropbox</button></p></form>
<p style="color:#666;font-size:14px">Dropbox then asks you to sign in and allow it. This page works for 15 minutes.</p>`;
const dbxForm = (connected = false) => `<form method="post" action="/dropbox"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><p><button name="action" value="connect">${connected ? 'Reconnect' : 'Connect to Dropbox'}</button>${connected ? ' <button name="action" value="disconnect" style="background:#8a2a1e">Disconnect</button>' : ''}</p></form>`;

const STUDIO = 'https://claude.ai/artifact/R7gZ2f9VoeAAY4SNccn7KD';
function studioPage() {
  const icon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect width="180" height="180" fill="#2b4a3c"/><rect x="40" y="38" width="100" height="104" rx="6" fill="none" stroke="#fff" stroke-width="10"/><line x1="90" y1="38" x2="90" y2="142" stroke="#fff" stroke-width="8"/><line x1="40" y1="78" x2="140" y2="78" stroke="#fff" stroke-width="8"/></svg>')}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Cabinet Studio</title><meta name="apple-mobile-web-app-title" content="Cabinet Studio"><link rel="apple-touch-icon" href="${icon}"><link rel="icon" href="${icon}">
<style>body{font:17px/1.5 -apple-system,system-ui,sans-serif;max-width:520px;margin:20vh auto;padding:0 16px;color:#1d2127;text-align:center}a{display:inline-block;margin-top:12px;padding:12px 22px;background:#2b4a3c;color:#fff;border-radius:8px;text-decoration:none}</style></head>
<body><h1>Cabinet Studio</h1><div id="add"><p>To put Cabinet Studio on the Home Screen: tap <b>Share</b>, then <b>Add to Home Screen</b>, then <b>Add</b>.</p><p style="color:#646d78;font-size:15px">The icon opens Cabinet Studio in Safari. Sign in to claude.ai in Safari once if it asks.</p></div><p id="go" style="display:none">Opening Cabinet Studio…</p>
<script>if(/[?&]go/.test(location.search)){document.getElementById('add').style.display='none';document.getElementById('go').style.display='';location.replace(${JSON.stringify(STUDIO)})}else{history.replaceState(null,'',location.pathname+'?go')}</script></body></html>`;
}

function legalPage(eula: boolean) {
  const body = eula
    ? '<p>This portal is used only by CJC Custom Carpentry LLC to share proposals, agreements and invoices with its own clients. It is provided as is. Clients use it to view and sign their own project documents and to reach QuickBooks’ payment page for their invoices.</p>'
    : '<p>The portal keeps what CJC Custom Carpentry LLC publishes for each client (proposal, renderings, documents), the client’s signature with its time, IP address and browser, and page view times. QuickBooks is used only to make and track the shop’s own invoices; no QuickBooks data is shared with anyone else. Data is stored with Cloudflare. Contact the shop to have a record removed where the law allows.</p>';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${eula ? 'End-user agreement' : 'Privacy'}</title><style>body{font:16px/1.55 system-ui,sans-serif;max-width:640px;margin:8vh auto;padding:0 16px}</style></head><body><h1>${eula ? 'End-user license agreement' : 'Privacy policy'}</h1>${body}</body></html>`;
}

/* ---------- Setup page ---------- */

async function setup(request: Request, url: URL, key: string, next = ''): Promise<Response> {
  if (!key) {
    const suggestion = randomToken(24);
    return setupPage('Almost there', `<p>Storage is connected. Now add a <b>Secret</b> named <code>SHOP_KEY</code> in this worker’s <b>Settings → Variables and Secrets</b>. Make up a long password, or use this one (copy it somewhere safe first):</p><input readonly value="${suggestion}" onclick="this.select()"><p>Save and deploy, then reload this page.</p>`);
  }
  if (request.method === 'POST') {
    const pasted = String((await request.formData()).get('key') || '').trim();
    // The current key, or the new one while rotating (its address works too, until it replaces the old)
    const match = [key, next].filter(Boolean).find((k) => k === pasted);
    if (match) {
      const address = `${url.origin}/${await shopCode(match)}`;
      return setupPage('Your connector address', `<p>In claude.ai go to <b>Settings → Connectors → Add custom connector</b>, name it <b>CJC Portal</b> and paste this address:</p><input readonly value="${address}" onclick="this.select()"><p><button onclick="navigator.clipboard.writeText('${address}');this.textContent='Copied'">Copy</button></p><p class="note">Keep it private: it can publish and read your client pages.</p>`);
    }
    return setupPage('That key doesn’t match', '<p>Paste the same SHOP_KEY you saved in Cloudflare.</p>' + keyForm());
  }
  return setupPage('CJC client portal is running', '<p>Storage: <b>connected</b>. SHOP_KEY: <b>saved</b>. Paste the same SHOP_KEY below to get the connector address for Cabinet Studio.</p>' + keyForm());
}
const keyForm = () => '<form method="post" action="/setup"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><button>Get the connector address</button></form>';
async function shopCode(key: string) { return (await sha256(`cjc-portal-connector:${key}`)).slice(0, 40); }
function setupPage(title: string, body: string) {
  return html(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;max-width:560px;margin:10vh auto;padding:0 16px;color:#1d2127;background:#fbfbfc}input{width:100%;box-sizing:border-box;padding:10px;font:inherit;border:1px solid #c9ced6;border-radius:6px;margin:6px 0}button{padding:9px 16px;font:inherit;border:0;border-radius:6px;background:#2b4a3c;color:#fff;cursor:pointer}.note{color:#646d78;font-size:14px}code{background:#eef0f2;padding:1px 4px;border-radius:4px}</style>
</head><body><h1>${title}</h1>${body}</body></html>`);
}

/* ---------- The shop's connector (MCP) ---------- */

const TOOLS = [
  { name: 'get_shop', description: 'The portal’s shop profile: company lines, about blurb, terms, and the documents (licenses, insurance) with their expiration dates.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'update_shop', description: 'Change the shop profile shown on every client page. Only the fields sent change.',
    inputSchema: { type: 'object', properties: { company: { type: 'array', items: { type: 'string' } }, about: { type: 'string' }, terms: { type: 'string' }, contactEmail: { type: 'string' } } },
  },
  {
    name: 'upload_shop_doc', description: 'Add or replace a shop document shown to every client (license, insurance certificate, terms PDF). Send base64 bytes, or a Dropbox temporary link; up to about 20 MB.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Replace this document; omit for a new one.' }, title: { type: 'string' }, kind: { type: 'string', enum: ['license', 'insurance', 'terms', 'other'] }, mimeType: { type: 'string' }, expires: { type: 'string', description: 'YYYY-MM-DD, for reminders.' }, data: { type: 'string', description: 'Base64 bytes.' }, source_url: { type: 'string', description: 'Or: a Dropbox temporary download link for the portal to fetch.' } }, required: ['title', 'kind'] },
  },
  { name: 'delete_shop_doc', description: 'Remove a shop document.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  {
    name: 'publish_proposal', description: 'Create or update a client’s project page with the proposal: the scope and purchase agreement (HTML), price, and renderings. Returns the private link. A signed proposal is not replaced unless replace_signed is true. selections_included lists the client’s choices the price includes (selection id to option id); a choice made but not included holds up signing.',
    inputSchema: {
      type: 'object',
      properties: {
        job_id: { type: 'string' }, project: { type: 'string' },
        client: { type: 'object', properties: { first: { type: 'string' }, last: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' }, address: { type: 'string' } } },
        agreement_html: { type: 'string' }, total: { type: 'number' }, deposit: { type: 'number' },
        dropbox_folder: { type: 'object', description: 'The client\'s Dropbox folder (id and path): the signed agreement is saved there when they sign.', properties: { id: { type: 'string' }, path: { type: 'string' } } },
        summary: { type: 'object', description: 'The plain-language page: areas (title, items) and materials (label, value).' },
        sections: { type: 'array', description: 'The base price in sections (label, price).', items: { type: 'object' } },
        options: { type: 'array', description: 'Options the client can tick when signing (id, label, price, items).', items: { type: 'object' } },
        renderings: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, mimeType: { type: 'string' }, data: { type: 'string' }, ai: { type: 'boolean', description: 'An AI-enhanced picture: labelled on the page as possibly differing from the engineered design.' } }, required: ['data'] } },
        keep_renderings: { type: 'boolean', description: 'Leave the renderings already published as they are.' },
        design: { type: 'object', description: 'The design this proposal prices: its revision fingerprint and alternative (kept with the signature)', properties: { fingerprint: { type: 'string' }, alt_id: { type: 'string' }, alt_name: { type: 'string' } } },
        selections_included: { type: 'object', description: 'The client’s choices this proposal’s price includes: selection id to option id', additionalProperties: { type: 'string' } },
        replace_signed: { type: 'boolean' },
      },
      required: ['job_id', 'project', 'agreement_html', 'total', 'deposit'],
    },
  },
  { name: 'job_status', description: 'Where a client’s page stands: link, views, signature (who, when), cancellation and its deadline.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  {
    name: 'delete_job', description: 'Take a job off the portal for good: its page, link and renderings. Send confirm equal to the job_id. A signed or invoiced job is refused unless even_signed is true, since the signature is the record of the contract.',
    inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, confirm: { type: 'string' }, even_signed: { type: 'boolean' } }, required: ['job_id', 'confirm'] },
  },
  {
    name: 'publish_model', description: 'Share the 3D model (a .glb, base64) on a signed job’s page, for the client to look around and pin comments on. Sent in pieces under about 900 KB: part 0..parts-1; the last part puts it together.',
    inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, part: { type: 'number' }, parts: { type: 'number' }, data: { type: 'string' } }, required: ['job_id', 'part', 'parts', 'data'] },
  },
  {
    name: 'publish_drawings', description: 'Share the drawing set (one HTML document) on a signed job’s page, for the client to review and comment on. Refused before the agreement is signed.',
    inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, html: { type: 'string' }, title: { type: 'string' }, css: { type: 'string', description: 'Styles for the sheets' }, fingerprint: { type: 'string', description: 'The design revision these drawings were made from' }, alt_id: { type: 'string' }, alt_name: { type: 'string', description: 'The design alternative drawn' }, sheets: { type: 'array', description: 'The sheets one by one (number, title, svg) so the client can mark changes on them', items: { type: 'object', properties: { number: { type: 'string' }, title: { type: 'string' }, svg: { type: 'string' } } } } }, required: ['job_id', 'html'] },
  },
  {
    name: 'publish_change_order', description: 'Put a change order on a signed job’s page for the client to approve (sign) or decline: what changes, a price for each line (negative for a credit), the working days it adds (or hours of work, for a small change), and whether it’s invoiced when approved or added to the final payment.',
    inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, title: { type: 'string' }, lines: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, amount: { type: 'number' } }, required: ['label', 'amount'] } }, days: { type: 'number' }, hours: { type: 'number' }, note: { type: 'string' }, billing: { type: 'string', enum: ['now', 'final'] }, selections: { type: 'array', description: 'The client’s choices this change order settles (each waiting for one): selection id and the option chosen.', items: { type: 'object', properties: { id: { type: 'string' }, option_id: { type: 'string' } }, required: ['id', 'option_id'] } } }, required: ['job_id', 'title', 'lines'] },
  },
  { name: 'void_change_order', description: 'Take back a change order the client hasn’t answered yet.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, id: { type: 'string' } }, required: ['job_id', 'id'] } },
  { name: 'save_signed_agreement', description: 'Save the signed agreement (and any approved change orders) into the client\'s Dropbox folder as files to print or keep. Uses the job\'s folder from publishing, or the folder given. Never replaces a file.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, folder: { type: 'string', description: 'Dropbox folder path, when the job doesn\'t know its folder yet.' } }, required: ['job_id'] } },
  { name: 'restore_signed', description: 'Undo replacing a signed agreement: put the signed version and its signature back on the client’s page, while the new version is unsigned.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'reply_comment', description: 'Answer the client on their page. Marks their comments read.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, text: { type: 'string' }, about: { type: 'string' } }, required: ['job_id', 'text'] } },
  { name: 'mark_comments_read', description: 'Mark the client’s comments on a job as read.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'list_jobs', description: 'Every job on the portal with its status.', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_appointments', description: 'Appointments on the portal calendar, soonest first. By default from yesterday on; pass from (ISO date) for older.', inputSchema: { type: 'object', properties: { from: { type: 'string' }, job_id: { type: 'string' } } } },
  {
    name: 'save_appointment', description: 'Add an appointment, or change one (pass its id). Times are ISO with an offset or Z.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, job_id: { type: 'string' }, who: { type: 'string' }, kind: { type: 'string', enum: ['measure', 'design', 'review', 'install', 'delivery', 'other'] }, start: { type: 'string' }, minutes: { type: 'number' }, location: { type: 'string' }, phone: { type: 'string' }, notes: { type: 'string', description: 'Private to Cody.' }, client_note: { type: 'string', description: 'Shown to the client.' }, remind: { type: 'array', items: { type: 'number' }, description: 'Alerts, minutes before.' }, share: { type: 'boolean', description: 'Show on the client’s project page.' }, folder: { type: 'object', properties: { id: { type: 'string' }, stage: { type: 'string' } } }, cancelled: { type: 'boolean' } }, required: ['start'] },
  },
  { name: 'delete_appointment', description: 'Remove an appointment from the calendar.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'calendar_feed', description: 'The private calendar address for Cody’s phone to subscribe to.', inputSchema: { type: 'object', properties: {} } },
  { name: 'publish_selections', description: 'Put choices for the client to make on their page (finishes, hardware, options): each with a title, options and what each does to the price, a deadline, and what it holds up. Choices already made stay. On a signed job, a choice that changes the price waits for a change order.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, selections: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, required: { type: 'boolean' }, deadline: { type: 'string' }, affects: { type: 'array', items: { type: 'string' } }, options: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, price_delta: { type: 'number' }, note: { type: 'string' } }, required: ['id', 'label'] } } }, required: ['id', 'title', 'options'] } } }, required: ['job_id', 'selections'] } },
  { name: 'update_project_info', description: 'The client page’s timeline milestones (label, date YYYY-MM-DD, done), care instructions and warranty (shown once signed), and the design alternatives priced (name, total, highlights, ref: the design reference XXXX-XXXX; current marks the one proposed).', inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, milestones: { type: 'array', items: { type: 'object' } }, care: { type: 'string' }, care_for: { type: 'string', description: 'What the care is for, as a heading reads it: "your cabinetry", "your furniture"' }, warranty: { type: 'string' }, alternatives: { type: 'array', items: { type: 'object' } } }, required: ['job_id'] } },
  { name: 'clock_state', description: 'The Shop Clock now: the timer (project, activity, since when, running or paused), the last project and activity, active projects, activities, favorites, today’s entries, the CNC, and alerts (a forgotten timer).', inputSchema: { type: 'object', properties: {} } },
  { name: 'clock_op', description: 'Change the Shop Clock: start (job_id, activity), switchActivity (activity; the project carries on), switchJob (job_id), pause, break, resume, resumeLast, stop. op_id makes it happen once; at (ms) is when it happened, for a change made offline.', inputSchema: { type: 'object', properties: { op: { type: 'string', enum: ['start', 'switchActivity', 'switchJob', 'pause', 'break', 'resume', 'resumeLast', 'stop'] }, op_id: { type: 'string' }, job_id: { type: 'string' }, activity: { type: 'string' }, at: { type: 'number' }, device: { type: 'string' } }, required: ['op', 'op_id'] } },
  { name: 'clock_entries', description: 'Labor entries, CNC runs and arrival/departure events between two times (ms).', inputSchema: { type: 'object', properties: { from: { type: 'number' }, to: { type: 'number' } } } },
  { name: 'clock_save_entry', description: 'Correct an entry or add one (entry: id to change, job_id, activity, start, end ms, note, status). mode: refuse (default) an overlap with other owner labor, trim the others, or fit this one into free time.', inputSchema: { type: 'object', properties: { op_id: { type: 'string' }, entry: { type: 'object' }, mode: { type: 'string', enum: ['refuse', 'trim', 'fit'] } }, required: ['op_id', 'entry'] } },
  { name: 'clock_delete_entry', description: 'Remove a labor entry.', inputSchema: { type: 'object', properties: { op_id: { type: 'string' }, id: { type: 'string' } }, required: ['op_id', 'id'] } },
  { name: 'clock_assign', description: 'Assign entries to a project or activity, or confirm them, in one go.', inputSchema: { type: 'object', properties: { op_id: { type: 'string' }, ids: { type: 'array', items: { type: 'string' } }, job_id: { type: 'string' }, activity: { type: 'string' }, status: { type: 'string', enum: ['confirmed', 'estimated', 'provisional'] } }, required: ['op_id', 'ids'] } },
  { name: 'clock_provisional', description: 'Time detected in Cabinet Studio, as provisional entries in time nothing else covers (list of job_id, activity, start, end).', inputSchema: { type: 'object', properties: { op_id: { type: 'string' }, list: { type: 'array', items: { type: 'object' } }, device: { type: 'string' } }, required: ['op_id', 'list'] } },
  { name: 'clock_machine', description: 'The CNC’s run time, apart from the owner’s: start (job_id, attended) or stop; add a run typed in (start, end ms); delete one (id).', inputSchema: { type: 'object', properties: { op_id: { type: 'string' }, op: { type: 'string', enum: ['start', 'stop', 'add', 'delete'] }, job_id: { type: 'string' }, attended: { type: 'boolean' }, at: { type: 'number' }, start: { type: 'number' }, end: { type: 'number' }, id: { type: 'string' } }, required: ['op_id', 'op'] } },
  { name: 'clock_sync_jobs', description: 'The shop’s jobs for the clock’s project lists (id, name, code, client, status). No prices.', inputSchema: { type: 'object', properties: { jobs: { type: 'array', items: { type: 'object' } } }, required: ['jobs'] } },
  { name: 'clock_settings', description: 'The clock’s settings (activities, favorites, activity detection, forgotten-timer limits, Lock Screen privacy, places, comparison periods); with patch, change them.', inputSchema: { type: 'object', properties: { patch: { type: 'object' } } } },
  { name: 'clock_import', description: 'Bring labor entries and CNC runs onto the clock (from Cabinet Studio’s own records, or a backup), by id, kept as they were.', inputSchema: { type: 'object', properties: { entries: { type: 'array', items: { type: 'object' } }, runs: { type: 'array', items: { type: 'object' } } }, required: ['entries'] } },
  { name: 'clock_export', description: 'Everything on the clock, for a backup.', inputSchema: { type: 'object', properties: {} } },
  { name: 'clock_devices', description: 'Paired clock devices (kiosk, iPhone): list them; pair: true makes a one-time pairing code (15 minutes) for a new one; revoke: an id, or all.', inputSchema: { type: 'object', properties: { pair: { type: 'boolean' }, label: { type: 'string' }, revoke: { type: 'string' } } } },
  { name: 'qb_connect_link', description: 'A one-time link (15 minutes) that starts connecting QuickBooks: open it, sign in to Intuit and pick the company. No SHOP_KEY needed.', inputSchema: { type: 'object', properties: {} } },
  { name: 'dropbox_connect_link', description: 'A one-time link (15 minutes) that starts connecting Dropbox for photos. No SHOP_KEY needed.', inputSchema: { type: 'object', properties: {} } },
  { name: 'qb_status', description: 'Whether QuickBooks Online is set up and connected, to which company, the invoice settings, and the address of the page for connecting it.', inputSchema: { type: 'object', properties: {} } },
  { name: 'dropbox_status', description: 'Whether the portal can save photos to Dropbox, whose Dropbox it is, and the address of the page for connecting it.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'save_photo', description: 'Save one photo (base64 JPEG/PNG/HEIC) into a Dropbox folder, e.g. a client\'s folder plus /Photos. Never replaces a file: a taken name gets a number added. Up to about 15 MB.',
    inputSchema: { type: 'object', properties: { folder: { type: 'string', description: 'Dropbox path of the folder, like /CJC/Jobs/To quote/Smith, Jane/Photos. Made if missing.' }, name: { type: 'string', description: 'File name, like 2026-10-27 0915 Kitchen.jpg' }, data: { type: 'string', description: 'Base64 bytes.' } }, required: ['folder', 'name', 'data'] },
  },
  {
    name: 'save_video_chunk', description: 'Save a video into a Dropbox folder in pieces of a few MB: send the first piece with offset 0 (no session) to start; send each next piece with the session and the offset so far; send the last piece with folder and name to finish (a video that fits in one piece can go with folder and name straight away). Never replaces a file.',
    inputSchema: { type: 'object', properties: { session: { type: 'string', description: 'From the first piece.' }, offset: { type: 'number', description: 'Bytes sent before this piece.' }, data: { type: 'string', description: 'This piece, base64.' }, folder: { type: 'string', description: 'With the last piece: the Dropbox folder, like /CJC/Jobs/To quote/Smith, Jane/Videos.' }, name: { type: 'string', description: 'With the last piece: the file name, like 2026-11-09 1015 walkthrough.mov' } }, required: ['offset', 'data'] },
  },
  {
    name: 'save_text_file', description: 'Save one of a job\'s text files (the design json, client sheet md, quote html) in Dropbox over itself, so Dropbox keeps every version in the file\'s history. With rev: only if the file is still that revision, else an error starting CONFLICT and nothing written. Returns the new rev.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Dropbox path of the file, like /CJC/Jobs/To quote/Smith, Jane/Cabinet Studio design.json' }, content: { type: 'string' }, rev: { type: 'string', description: 'The revision this copy last read or wrote; leave out to write over whatever is there.' } }, required: ['path', 'content'] },
  },
  {
    name: 'file_revisions', description: 'A job text file\'s saved versions in Dropbox, newest first: rev, server_modified, size.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, limit: { type: 'number' } }, required: ['path'] },
  },
  {
    name: 'read_file_revision', description: 'The contents of one saved version of a job text file, by its rev from file_revisions.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, rev: { type: 'string' } }, required: ['path', 'rev'] },
  },
  { name: 'qb_items', description: 'The QuickBooks products/services (type Service) an invoice line can use.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'qb_settings', description: 'Change the invoice settings. Only the fields sent change.',
    inputSchema: { type: 'object', properties: { item_id: { type: 'string' }, item_name: { type: 'string' }, auto_deposit: { type: 'boolean', description: 'Make and send the deposit invoice when the client signs.' }, email: { type: 'boolean', description: 'Have QuickBooks email invoices to the client.' } } },
  },
  {
    name: 'create_invoice', description: 'Make a QuickBooks invoice for a job (with card/ACH payment on), and email it when that is on. Deposit defaults to the proposal deposit; final defaults to the total with approved change orders, less what was invoiced before. For an approved change order billed on its own, send kind change with change_order_id.',
    inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, kind: { type: 'string', enum: ['deposit', 'final', 'change'] }, amount: { type: 'number' }, description: { type: 'string' }, change_order_id: { type: 'string' } }, required: ['job_id', 'kind'] },
  },
  {
    name: 'record_payment', description: 'Record a check or cash payment against one of the job’s invoices in QuickBooks.',
    inputSchema: { type: 'object', properties: { job_id: { type: 'string' }, invoice_id: { type: 'string' }, method: { type: 'string', enum: ['check', 'cash', 'other'] }, amount: { type: 'number' }, ref: { type: 'string', description: 'Check number.' } }, required: ['job_id', 'invoice_id', 'method', 'amount'] },
  },
];

type Rpc = { id?: unknown; method?: string; params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string } };
const rpcOk = (id: unknown, result: unknown) => ({ jsonrpc: '2.0', id, result });
const rpcErr = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function rpc(raw: unknown, env: Env, url: URL) {
  const { id, method, params } = (raw || {}) as Rpc;
  if (id === undefined || id === null) return null;
  try {
    switch (method) {
      case 'initialize': return rpcOk(id, { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'cjc-portal', version: '1.0.0' } });
      case 'ping': return rpcOk(id, {});
      case 'tools/list': return rpcOk(id, { tools: TOOLS });
      case 'tools/call': {
        const out = await tool(String(params?.name), params?.arguments || {}, env, url);
        return rpcOk(id, { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out });
      }
      default: return rpcErr(id, -32601, `Unknown method ${method}`);
    }
  } catch (e) {
    return rpcOk(id, { isError: true, content: [{ type: 'text', text: String((e as Error)?.message || e) }] });
  }
}

const status = (j: Job, url: URL) => ({
  job_id: j.jobId, project: j.project, url: `${url.origin}/p/${j.token}`, version: j.proposal.version, publishedAt: j.proposal.publishedAt,
  views: (j.views ?? []).length, lastViewed: j.views?.length ? j.views[j.views.length - 1] : null,
  signed: j.signature ? { name: j.signature.name, at: j.signature.at, version: j.signature.version, current: j.signature.hash === j.proposal.hash, total: signedTotals(j).total, deposit: signedTotals(j).deposit, ...(j.signature.total != null ? { options: (j.proposal.options ?? []).filter((o) => j.signature!.options?.includes(o.id)).map((o) => o.label) } : {}), ...(j.signature.payBy ? { payBy: j.signature.payBy } : {}) } : null,
  signed_saved: j.signedSaved ?? null,
  cancelDeadline: j.signature ? cancelDeadline(easternYmd(j.signature.at)) : null,
  cancelled: j.cancelled ? { at: j.cancelled.at } : null,
  invoices: (j.invoices ?? []).map((i) => ({ id: i.id, kind: i.kind, number: i.docNumber ?? null, amount: i.amount, balance: i.balance, paid: i.balance <= 0, emailed: !!i.emailed, payLink: !!i.link, createdAt: i.createdAt, payments: i.payments ?? [] })),
  invoiceError: j.invoiceError ?? null,
  drawings: j.drawings ?? null,
  model: j.model ?? null,
  comments: j.comments ?? [],
  unread: (j.comments ?? []).filter((c) => c.from === 'client' && !c.read).length,
  change_orders: (j.changeOrders ?? []).map((c) => ({ id: c.id, number: c.number, title: c.title, lines: c.lines, amount: c.amount, days: c.days ?? null, hours: c.hours ?? null, note: c.note ?? null, billing: c.billing, publishedAt: c.publishedAt, url: `${url.origin}/p/${j.token}/change/${c.id}`, approved: c.signature ? { name: c.signature.name, at: c.signature.at } : null, declined: c.declined ?? null, voided: c.voided ?? null, invoiceId: c.invoiceId ?? null })),
  adjusted_total: j.signature ? adjustedTotal(j) : null,
  replaced_signed: !j.signature && j.replacedSigned ? j.replacedSigned : null,
  design_shared: j.designShared ? { at: j.designShared.at } : null,
  drawing_approvals: (sr(j).approvals ?? []).filter((a) => a.kind === 'drawings').map((a) => ({ version: a.version, fingerprint: a.design?.fingerprint, altId: a.design?.altId, altName: a.design?.altName, name: a.name, at: a.at })),
  decisions_made: (sr(j).selections ?? []).filter((x) => x.chosen && x.chosen.by !== 'The proposal').map((x) => ({ id: x.id, optionId: x.chosen!.optionId, label: x.chosen!.label, priceDelta: x.chosen!.priceDelta, name: x.chosen!.by, at: x.chosen!.at, state: x.chosen!.state, awaitingChangeOrder: x.chosen!.state === 'awaiting-change-order', ...(x.chosen!.changeOrderId ? { changeOrder: { id: x.chosen!.changeOrderId, number: x.chosen!.changeOrderNumber } } : {}), ...(x.settled ? { inForce: { optionId: x.settled.optionId, label: x.settled.label, priceDelta: x.settled.priceDelta, state: x.settled.state } } : {}) })),
  selections_reconciliation: reconcile(j),
  proposal_needs_update: j.signature ? [] : choicesNotInProposal(j).map((x) => ({ id: x.id, title: x.title, optionId: x.chosen!.optionId, label: x.chosen!.label, priceDelta: x.chosen!.priceDelta })),
  outstanding: outstanding(j).map((o) => o.text),
  signed_design: j.signature?.design ?? null,
});

/** A file from a Dropbox temporary link. Only Dropbox's own download hosts, so the portal can't be pointed elsewhere. */
async function fetchDropbox(src: string): Promise<ArrayBuffer> {
  const u = new URL(src);
  if (u.protocol !== 'https:' || !/(^|\.)dropboxusercontent\.com$/.test(u.hostname)) throw new Error('Only Dropbox download links can be fetched.');
  const res = await fetch(u.href, { redirect: 'follow' });
  if (!res.ok) throw new Error(`Dropbox answered ${res.status}; the link may have expired.`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > 24e6) throw new Error('That file is over the portal’s 24 MB limit.');
  return buf;
}

async function tool(name: string, a: Record<string, unknown>, env: Env, url: URL): Promise<Record<string, unknown>> {
  const str = (k: string) => (typeof a[k] === 'string' ? (a[k] as string) : undefined);
  switch (name) {
    case 'get_shop': return { shop: await getShop(env) };
    case 'update_shop': {
      const s = await getShop(env);
      if (Array.isArray(a.company)) s.company = (a.company as unknown[]).map(String);
      for (const k of ['about', 'terms', 'contactEmail'] as const) if (str(k) !== undefined) s[k] = str(k)!;
      await putShop(env, s);
      return { shop: s };
    }
    case 'upload_shop_doc': {
      const s = await getShop(env);
      const bytes = str('source_url') ? await fetchDropbox(str('source_url')!) : b64ToBytes(String(a.data || ''));
      if (!bytes.byteLength) throw new Error('The document is empty.');
      const id = str('id') && s.docs.some((d) => d.id === str('id')) ? str('id')! : randomToken(9);
      const doc: ShopDoc = { id, title: str('title') || 'Document', kind: (str('kind') as ShopDoc['kind']) || 'other', mimeType: str('mimeType') || 'application/pdf', size: bytes.byteLength, expires: str('expires') || undefined, uploadedAt: Date.now() };
      await env.PORTAL.put(`doc:${id}`, bytes, { metadata: { mimeType: doc.mimeType } });
      s.docs = [...s.docs.filter((d) => d.id !== id), doc];
      await putShop(env, s);
      return { doc };
    }
    case 'delete_shop_doc': {
      const s = await getShop(env);
      s.docs = s.docs.filter((d) => d.id !== str('id'));
      await env.PORTAL.delete(`doc:${str('id')}`);
      await putShop(env, s);
      return { ok: true };
    }
    case 'publish_proposal': {
      const jobId = String(a.job_id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
      if (!jobId) throw new Error('job_id is needed.');
      const old = await getJob(env, jobId);
      if (old?.signature && !old.cancelled && !a.replace_signed) throw new Error('This proposal is already signed. Publish with replace_signed to put up a new version for signing.');
      const shop = await getShop(env);
      // The plain-language page can ride inside the agreement (a connector that still has the old list
      // of fields drops new ones); it's taken back out before the agreement is stored and fingerprinted
      const carried = readCarried(String(a.agreement_html || ''));
      if (carried.data) for (const k of ['summary', 'sections', 'options', 'pay', 'ways', 'pick', 'dropbox_folder'] as const) if (a[k] == null && carried.data[k] != null) a[k] = carried.data[k];
      const dbxIn = a.dropbox_folder as { id?: unknown; path?: unknown } | undefined;
      const dropbox = dbxIn && typeof dbxIn.path === 'string' && dbxIn.path.startsWith('/') ? { path: dbxIn.path.slice(0, 500), ...(typeof dbxIn.id === 'string' && /^id:[A-Za-z0-9_-]+$/.test(dbxIn.id) ? { id: dbxIn.id } : {}) } : undefined;
      const agreementHtml = carried.html;
      const version = (old?.proposal.version ?? 0) + 1;
      const hash = await sha256(`${agreementHtml}\n--terms--\n${shop.terms}`);
      let renderings = old?.renderings ?? [];
      if (!a.keep_renderings && Array.isArray(a.renderings)) {
        for (const r of renderings) await env.PORTAL.delete(`img:${jobId}:${r.id}`);
        renderings = [];
        for (const r of (a.renderings as { name?: string; mimeType?: string; data: string; ai?: boolean }[]).slice(0, 12)) {
          const rid = randomToken(9);
          await env.PORTAL.put(`img:${jobId}:${rid}`, b64ToBytes(r.data), { metadata: { mimeType: r.mimeType || 'image/jpeg' } });
          renderings.push({ id: rid, name: r.name || 'Rendering', mimeType: r.mimeType || 'image/jpeg', ...(r.ai ? { ai: true } : {}) });
        }
      }
      const token = old?.token ?? randomToken(18);
      const job: Job = {
        jobId, token, client: (a.client as Job['client']) ?? old?.client ?? {}, project: String(a.project || old?.project || 'Your project'), stage: 'proposal',
        proposal: { agreementHtml, total: Number(a.total) || 0, deposit: Number(a.deposit) || 0, publishedAt: Date.now(), version, hash, terms: shop.terms, ...cleanSummary(a) },
        renderings, views: old?.views ?? [],
        history: old?.history ?? [],
        invoices: old?.invoices ?? [],
        comments: old?.comments ?? [],
        ...(old?.drawings ? { drawings: old.drawings } : {}),
        ...(old?.model ? { model: old.model } : {}),
        ...(old?.changeOrders ? { changeOrders: old.changeOrders } : {}),
        ...(old?.replacedSigned && !old.signature ? { replacedSigned: old.replacedSigned } : {}),
        ...(old?.designShared ? { designShared: old.designShared } : {}),
        ...(dropbox ?? old?.dropbox ? { dropbox: dropbox ?? old!.dropbox } : {}),
      };
      // A cancelled or replaced signature leaves the page but stays on record in the job's history
      if (old?.signature) job.history!.push({ ...old.signature, ...(old.cancelled ? { cancelled: old.cancelled } : {}) });
      // A signed agreement replaced by a new version is kept whole, so a mistake can be undone
      if (old?.signature && !old.cancelled) {
        await env.PORTAL.put(`prev:${jobId}`, JSON.stringify({ proposal: old.proposal, signature: old.signature }));
        job.replacedSigned = { version: old.signature.version, name: old.signature.name, at: Date.now() };
      }
      // The showroom's records carry over to the new version (approvals, choices, the timeline and care notes)
      if (old) for (const k of ['approvals', 'selections', 'info', 'drawingsDesign', 'retiredSelections', 'coChoices'] as const) if (sr(old)[k] !== undefined) (sr(job) as unknown as Record<string, unknown>)[k] = sr(old)[k];
      const dz = a.design as { fingerprint?: unknown; alt_id?: unknown; alt_name?: unknown } | undefined;
      if (dz && typeof dz === 'object') sr(job).proposalDesign = { ...(dz.fingerprint ? { fingerprint: String(dz.fingerprint).slice(0, 80) } : {}), ...(dz.alt_id ? { altId: String(dz.alt_id).slice(0, 60) } : {}), ...(dz.alt_name ? { altName: String(dz.alt_name).slice(0, 80) } : {}) };
      // The choices this proposal's price includes (selection id to option id): a choice made but not in it holds up signing
      if (a.selections_included && typeof a.selections_included === 'object') sr(job).proposalChoices = Object.fromEntries(Object.entries(a.selections_included as Record<string, unknown>).slice(0, 40).map(([k, v]) => [k.slice(0, 60), String(v).slice(0, 60)]));
      // A signed agreement replaced: choices that were waiting for a change order now wait for this proposal instead
      if (old?.signature && !old.cancelled) for (const x of sr(job).selections ?? []) if (x.chosen?.state === 'awaiting-change-order') x.chosen = { ...x.chosen, state: 'pending-proposal' };
      await putJob(env, job);
      await env.PORTAL.put(`tok:${token}`, JSON.stringify(jobId));
      return status(job, url);
    }
    case 'save_signed_agreement': {
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job yet.');
      if (!j.signature) throw new Error('This agreement isn’t signed yet.');
      const folder = str('folder');
      if (folder && !folder.startsWith('/')) throw new Error('The folder is a Dropbox path starting with /.');
      if (folder) j.dropbox = { ...(j.dropbox?.id && j.dropbox.path === folder ? { id: j.dropbox.id } : {}), path: folder };
      const shop = await getShop(env);
      const saved = await saveSignedCopy(env, j, shop, folder);
      if (saved?.error) throw new Error(`Not saved: ${saved.error}`);
      const changes: string[] = [];
      for (const c of j.changeOrders ?? []) if (c.signature && !c.voided) { const p = await saveSignedChange(env, j, c, shop, j.token, folder); if (p) changes.push(p); }
      return { saved: saved?.path, change_orders: changes };
    }
    case 'restore_signed': {
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job.');
      if (j.signature) throw new Error('The version on the page is signed; there’s nothing to put back.');
      const prev = (await env.PORTAL.get(`prev:${j.jobId}`, 'json')) as { proposal: Job['proposal']; signature: NonNullable<Job['signature']> } | null;
      if (!prev || !j.replacedSigned) throw new Error('No replaced signed agreement is kept for this job.');
      j.proposal = prev.proposal;
      j.signature = prev.signature;
      j.history = (j.history ?? []).filter((h) => !(h.at === prev.signature.at && h.hash === prev.signature.hash));
      delete j.replacedSigned;
      await putJob(env, j);
      await env.PORTAL.delete(`prev:${j.jobId}`);
      return status(j, url);
    }
    case 'job_status': {
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job yet.');
      await catchUpSignedCopy(env, j);
      // Signed but no deposit invoice and no error on record: the signing was cut off before it was made
      if (j.signature && !j.cancelled && !j.invoiceError && !(j.invoices ?? []).some((i) => i.kind === 'deposit')) await autoDeposit(env, j);
      await freshInvoices(env, j, 0);
      return status(j, url);
    }
    case 'list_appointments': {
      const from = str('from') ?? new Date(Date.now() - 864e5).toISOString();
      return { appointments: (await listAppts(env)).filter((a) => a.start >= from && (!str('job_id') || a.jobId === str('job_id'))) };
    }
    case 'save_appointment': {
      const { job_id, client_note, ...rest } = a as Record<string, unknown>;
      return { appointment: await saveAppt(env, { ...(rest as Partial<Appointment>), ...(job_id !== undefined ? { jobId: String(job_id) || undefined } : {}), ...(client_note !== undefined ? { clientNote: String(client_note) } : {}), start: String(a.start) }) };
    }
    case 'delete_appointment': { await deleteAppt(env, String(a.id || '')); return { ok: true }; }
    case 'calendar_feed': {
      const key = String(env.SHOP_KEY || '').trim();
      if (!key) throw new Error('SHOP_KEY isn’t set.');
      const url2 = `${url.origin}/cal/${await feedCode(key)}.ics`;
      return { url: url2, webcal: url2.replace(/^https:/, 'webcal:') };
    }
    case 'qb_connect_link':
    case 'dropbox_connect_link': {
      const which = name === 'qb_connect_link' ? 'qb' : 'dbx';
      if (which === 'qb' && !qbReady(env)) throw new Error(`The ${which === 'qb' ? 'QuickBooks' : 'Dropbox'} keys aren’t in the portal yet.`);
      const t = randomToken(24);
      await env.PORTAL.put(`${which}link:${t}`, JSON.stringify(Date.now() + 15 * 60e3));
      return { url: `${url.origin}/${which === 'qb' ? 'qb' : 'dropbox'}/start?t=${t}`, expiresInMinutes: 15 };
    }
    case 'publish_selections': {
      const job = await getJob(env, String(a.job_id));
      if (!job) throw new Error('No such job.');
      const s1 = (v: unknown, n: number) => String(v ?? '').slice(0, n);
      putSelections(job, ((a.selections ?? []) as Record<string, unknown>[]).slice(0, 40).map((x) => ({
        id: s1(x.id, 60), title: s1(x.title, 160), required: x.required !== false,
        options: ((x.options ?? []) as Record<string, unknown>[]).slice(0, 20).map((o) => ({ id: s1(o.id, 60), label: s1(o.label, 160), priceDelta: Math.round((Number(o.price_delta ?? o.priceDelta) || 0) * 100) / 100, ...(o.note ? { note: s1(o.note, 300) } : {}) })),
        ...(/^\d{4}-\d{2}-\d{2}$/.test(String(x.deadline ?? '')) ? { deadline: String(x.deadline) } : {}),
        ...(Array.isArray(x.affects) ? { affects: (x.affects as unknown[]).map((v) => s1(v, 40)) } : {}),
      })));
      await putJob(env, job);
      return status(job, url);
    }
    case 'update_project_info': {
      const job = await getJob(env, String(a.job_id));
      if (!job) throw new Error('No such job.');
      const cur = sr(job).info ?? {};
      const s1 = (v: unknown, n: number) => String(v ?? '').slice(0, n);
      sr(job).info = {
        ...cur,
        ...(Array.isArray(a.milestones) ? { milestones: (a.milestones as Record<string, unknown>[]).slice(0, 30).map((m) => ({ label: s1(m.label, 160), ...(/^\d{4}-\d{2}-\d{2}$/.test(String(m.date ?? '')) ? { date: String(m.date) } : {}), ...(m.done ? { done: true } : {}) })) } : {}),
        ...(a.care !== undefined ? { care: s1(a.care, 8000) } : {}),
        ...(a.care_for !== undefined ? { careFor: s1(a.care_for, 60) } : {}),
        ...(a.warranty !== undefined ? { warranty: s1(a.warranty, 8000) } : {}),
        ...(Array.isArray(a.alternatives) ? { alternatives: (a.alternatives as Record<string, unknown>[]).slice(0, 6).map((x) => ({ id: s1(x.id, 60), name: s1(x.name, 80), total: Number(x.total) || 0, ...(typeof x.ref === 'string' && /^[0-9A-F]{4}-[0-9A-F]{4}$/.test(x.ref) ? { ref: x.ref } : {}), highlights: ((x.highlights ?? []) as unknown[]).slice(0, 8).map((h) => s1(h, 160)), ...(x.current ? { current: true } : {}) })) } : {}),
      };
      await putJob(env, job);
      return status(job, url);
    }
    case 'clock_state': return clockCall(env, 'state', {}, { source: 'desktop' });
    case 'clock_op': return clockCall(env, 'op', { opId: a.op_id, op: a.op, jobId: a.job_id, activity: a.activity, at: a.at, device: a.device ?? 'Cabinet Studio' }, { source: 'desktop', device: 'Cabinet Studio' });
    case 'clock_entries': return clockCall(env, 'entries', { from: a.from, to: a.to });
    case 'clock_save_entry': { const e = (a.entry ?? {}) as Record<string, unknown>; return clockCall(env, 'saveEntry', { opId: a.op_id, mode: a.mode, entry: { ...e, jobId: e.job_id ?? e.jobId, phase: e.activity ?? e.phase } }, { source: 'desktop', device: 'Cabinet Studio' }); }
    case 'clock_delete_entry': return clockCall(env, 'deleteEntry', { opId: a.op_id, id: a.id });
    case 'clock_assign': return clockCall(env, 'assign', { opId: a.op_id, ids: a.ids, patch: { ...(a.job_id ? { jobId: a.job_id } : {}), ...(a.activity ? { phase: a.activity } : {}), ...(a.status ? { status: a.status } : {}) } });
    case 'clock_provisional': return clockCall(env, 'provisional', { opId: a.op_id, list: ((a.list ?? []) as Record<string, unknown>[]).map((x) => ({ jobId: x.job_id ?? x.jobId, phase: x.activity ?? x.phase, start: x.start, end: x.end, note: x.note })) }, { device: String(a.device ?? 'Cabinet Studio'), source: 'auto' });
    case 'clock_machine': return clockCall(env, 'machine', { opId: a.op_id, op: a.op, jobId: a.job_id, attended: a.attended, at: a.at, start: a.start, end: a.end, id: a.id }, { source: 'desktop' });
    case 'clock_sync_jobs': return clockCall(env, 'syncJobs', { jobs: a.jobs });
    case 'clock_settings': return { settings: await clockCall(env, 'settings', a.patch ? { patch: a.patch } : {}) };
    case 'clock_import': return clockCall(env, 'import', { entries: a.entries, runs: a.runs });
    case 'clock_export': return clockCall(env, 'export');
    case 'clock_devices': {
      if (a.revoke) return { revoked: await revokeDevice(env, String(a.revoke) === 'all' ? 'all' : String(a.revoke)) };
      const out: Record<string, unknown> = { devices: await listDevices(env), kiosk: `${url.origin}/clock`, live_activity_push: apnsReady(env) };
      if (a.pair) out.pairing = await pairCode(env, String(a.label ?? 'Device'));
      return out;
    }
    case 'qb_status': {
      const conn = qbReady(env) ? await getConn(env) : null;
      return { configured: qbReady(env), connected: !!conn, company: conn?.companyName ?? null, sandbox: String(env.QB_ENV || '').toLowerCase() === 'sandbox', connectPage: `${url.origin}/qb`, redirectUri: `${url.origin}/qb/callback`, settings: await getQbSettings(env), expiresAt: conn?.refreshExp ?? null };
    }
    case 'dropbox_status': {
      const conn = dbxReady(env) ? await getDbx(env) : null;
      return { configured: dbxReady(env), connected: !!conn, name: conn?.name ?? null, email: conn?.email ?? null, connectPage: `${url.origin}/dropbox`, redirectUri: dbxRedirect(url.origin) };
    }
    case 'save_photo': {
      const folder = str('folder') || '', name = str('name') || '';
      if (!folder.startsWith('/') || !name) throw new Error('A photo needs a Dropbox folder (starting with /) and a file name.');
      if (!/\.(jpe?g|png|heic|heif|webp)$/i.test(name)) throw new Error('Only photos (jpg, png, heic, webp) can be saved this way.');
      const bytes = new Uint8Array(b64ToBytes(str('data') || ''));
      if (!bytes.length) throw new Error('The photo came through empty.');
      if (bytes.length > 15e6) throw new Error('That photo is over 15 MB.');
      return await dbxUpload(env, folder, name, bytes);
    }
    case 'save_video_chunk': {
      // A video in pieces of a few MB: start, add, finish (with the folder and name)
      const bytes = new Uint8Array(b64ToBytes(str('data') || ''));
      if (bytes.length > 12e6) throw new Error('Send the video in pieces of a few MB.');
      const folder = str('folder'), fname = str('name');
      if (fname !== undefined && !/\.(mov|mp4|m4v|3gp|webm|jpe?g|png|heic|heif|webp)$/i.test(fname)) throw new Error('Only videos and photos can be saved this way.');
      if (folder !== undefined && !folder.startsWith('/')) throw new Error('The folder has to start with /.');
      return await dbxChunk(env, { session: str('session') || undefined, offset: Number(a.offset) || 0, bytes, finish: folder && fname ? { folder, name: fname } : undefined });
    }
    case 'save_text_file': {
      const content = typeof a.content === 'string' ? a.content : '';
      if (content.length > 4e6) throw new Error('That file is over 4 MB.');
      return await dbxSaveText(env, str('path') || '', content, str('rev') || undefined);
    }
    case 'file_revisions': return { revisions: await dbxRevisions(env, str('path') || '', Number(a.limit) || 25) };
    case 'read_file_revision': return await dbxReadRevision(env, str('path') || '', str('rev') || '');
    case 'qb_items': return { items: await listItems(env) };
    case 'qb_settings': {
      const st = await getQbSettings(env);
      if (str('item_id') !== undefined) { st.itemId = str('item_id'); st.itemName = str('item_name'); }
      if (typeof a.auto_deposit === 'boolean') st.autoDeposit = a.auto_deposit;
      if (typeof a.email === 'boolean') st.email = a.email;
      await putQbSettings(env, st);
      return { settings: st };
    }
    case 'create_invoice': {
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job yet.');
      const kind = (str('kind') as QbInvoice['kind']) || 'deposit';
      if (!j.signature && kind !== 'deposit' && !a.amount) throw new Error('This job isn’t signed yet.');
      // Change orders are billed on their own when approved; the final invoice is the contract total less earlier contract invoices
      // A change order's own invoice
      if (kind === 'change' && str('change_order_id')) {
        const c = (j.changeOrders ?? []).find((x) => x.id === str('change_order_id') && !x.voided);
        if (!c?.signature) throw new Error('That change order isn’t approved yet.');
        if (c.invoiceId) throw new Error('That change order is already invoiced.');
        if (!(c.amount > 0)) throw new Error('A credit comes off the final payment; there’s nothing to invoice.');
        await billChange(env, j, c);
        await putJob(env, j);
        return status(j, url);
      }
      // Change orders count toward the final once approved; invoices made for one come off it, other change invoices don't
      const coInv = new Set((j.changeOrders ?? []).map((c) => c.invoiceId).filter(Boolean));
      const before = (j.invoices ?? []).filter((i) => i.kind !== 'change' || coInv.has(i.id)).reduce((t, i) => t + i.amount, 0);
      const t = signedTotals(j), total = adjustedTotal(j), changes = approvedChanges(j);
      const amount = typeof a.amount === 'number' ? a.amount : kind === 'deposit' ? t.deposit : kind === 'final' ? total - before : 0;
      const fm = (n: number) => `$${n.toLocaleString('en-US')}`;
      const description = str('description') || (kind === 'deposit' ? depositLine(j) : kind === 'final' ? `Final payment on ${j.project}: project total ${fm(total)}${changes ? ` (${fm(t.total)} signed, ${changes > 0 ? '+' : '−'}${fm(Math.abs(changes))} in approved change orders)` : ''} less ${fm(before)} invoiced before.` : `Change order on ${j.project}.`);
      // One deposit invoice per job: asking again (a retry after a timeout) answers with the one there
      if (kind === 'deposit' && (j.invoices ?? []).some((i) => i.kind === 'deposit')) {
        if (typeof a.amount === 'number') throw new Error('This job already has a deposit invoice.');
        return status(j, url);
      }
      // The same request again (the nth invoice of this kind, this amount) gets QuickBooks' first answer, never a second invoice
      const nth = (j.invoices ?? []).filter((i) => i.kind === kind).length + 1;
      const key = kind === 'deposit' ? `${j.jobId}:dep:v${j.proposal.version}` : `${j.jobId}:${kind}:${nth}:${Math.round(amount * 100)}`;
      const inv = await makeInvoice(env, j, kind, amount, description, key);
      if ((j.invoices ?? []).some((i) => i.id === inv.id)) return status(j, url);
      j.invoices = [...(j.invoices ?? []), inv];
      if (kind === 'deposit') j.invoiceError = undefined;
      await putJob(env, j);
      return status(j, url);
    }
    case 'record_payment': {
      const j = await getJob(env, String(a.job_id || ''));
      const inv = j?.invoices?.find((i) => i.id === str('invoice_id'));
      if (!j || !inv) throw new Error('That invoice isn’t on this job.');
      // Keyed by the invoice and how many payments it already has, so a retry can't record the same check twice
      await recordPayment(env, j, inv, (str('method') as 'check' | 'cash' | 'other') || 'check', Number(a.amount), str('ref'), `${inv.id}:pay:${(inv.payments ?? []).length + 1}:${Math.round(Number(a.amount) * 100)}`);
      await putJob(env, j);
      return status(j, url);
    }
    case 'delete_job': {
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job.');
      if (a.confirm !== j.jobId) throw new Error('confirm must be the job_id.');
      if ((j.signature || j.history?.length || j.invoices?.length) && a.even_signed !== true) throw new Error('This job has a signature or invoices on record. Send even_signed: true to delete it anyway.');
      for (const r of j.renderings) await env.PORTAL.delete(`img:${j.jobId}:${r.id}`);
      await env.PORTAL.delete(`dwg:${j.jobId}`);
      await env.PORTAL.delete(`dwgs:${j.jobId}`);
      await env.PORTAL.delete(`tok:${j.token}`);
      await env.PORTAL.delete(`job:${j.jobId}`);
      // Its visits go with it, so the calendar feed doesn't keep a job that no longer exists
      const appts = (await listAppts(env)).filter((x) => x.jobId === j.jobId);
      for (const x of appts) await deleteAppt(env, x.id);
      return { ok: true, deleted: j.jobId, appointments: appts.length };
    }
    case 'publish_drawings': {
      // A big set comes in pieces (each call is limited in size): the whole call as JSON, cut up, each piece
      // in html behind <!--CJC-PART i/n id-->; the last piece puts the call back together
      let d: Record<string, unknown> = a;
      const pm = String(a.html || '').match(/^<!--CJC-PART (\d+)\/(\d+) ([A-Za-z0-9]{4,40})-->/);
      if (pm) {
        const i = Number(pm[1]), n = Number(pm[2]), id = pm[3];
        if (!(n >= 1 && n <= 200 && i >= 0 && i < n)) throw new Error('Send the drawings as part 0 to n-1 of n (at most 200).');
        const key = (k: number) => `dwgp:${id}:${k}`;
        await env.PORTAL.put(key(i), JSON.stringify(String(a.html).slice(pm[0].length)), { expirationTtl: 3600 });
        if (i < n - 1) return { received: i + 1, of: n };
        let text = '';
        for (let k = 0; k < n; k++) {
          const piece = (await env.PORTAL.get(key(k), 'json')) as string | null;
          if (piece == null) throw new Error(`Piece ${k + 1} of the drawings is missing; send them again.`);
          text += piece;
        }
        for (let k = 0; k < n; k++) await env.PORTAL.delete(key(k));
        try { d = { ...(JSON.parse(text) as Record<string, unknown>), job_id: a.job_id }; } catch { throw new Error('The drawings came through incomplete; send them again.'); }
      }
      let doc = String(d.html || '');
      // A design draft for a returning client rides inside the document: <!--CJC-DESIGN base64(json)-->
      const dm = doc.match(/<!--CJC-DESIGN ([A-Za-z0-9+/=]+) -->/);
      let design: { project?: string; client?: Job['client'] } | null = null;
      if (dm) {
        doc = doc.replace(dm[0], '');
        try { design = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(dm[1]), (c) => c.charCodeAt(0)))); } catch { design = {}; }
      }
      const jobId = String(d.job_id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
      let j = await getJob(env, jobId);
      if (design && !j) {
        // A page with the design and nothing to sign yet; the proposal comes later to the same link
        if (!jobId) throw new Error('job_id is needed.');
        j = {
          jobId, token: randomToken(18), client: design.client ?? {}, project: String(design.project || 'Your project').slice(0, 160), stage: 'proposal',
          proposal: { agreementHtml: '', total: 0, deposit: 0, publishedAt: 0, version: 0, hash: '' },
          renderings: [], views: [], history: [], invoices: [], comments: [], designShared: { at: Date.now() },
        };
        await env.PORTAL.put(`tok:${j.token}`, JSON.stringify(jobId));
      } else if (design && j && !j.signature) {
        j.designShared = j.designShared ?? { at: Date.now() };
        if (design.client && !hasProposal(j)) j.client = design.client;
        if (design.project && !hasProposal(j)) j.project = String(design.project).slice(0, 160);
      }
      if (!j) throw new Error('No portal page for that job.');
      if (!canSeeDesign(j)) throw new Error('Drawings go to the client after the agreement is signed. For a returning client, share the design draft from Cabinet Studio instead.');
      if (!doc || doc.length > 20e6) throw new Error('The drawing set is empty or over 20 MB.');
      await env.PORTAL.put(`dwg:${j.jobId}`, new TextEncoder().encode(doc).buffer as ArrayBuffer);
      // The sheets one by one, for the page where the client marks changes on them
      const sheets = Array.isArray(d.sheets) ? (d.sheets as { number?: string; title?: string; svg?: string }[]).filter((x) => typeof x.svg === 'string' && x.svg.startsWith('<svg')).slice(0, 80).map((x) => ({ number: String(x.number || '').slice(0, 12), title: String(x.title || '').slice(0, 120), svg: x.svg! })) : [];
      if (sheets.length) await env.PORTAL.put(`dwgs:${j.jobId}`, JSON.stringify({ css: String(d.css || ''), sheets } satisfies DrawingSheets));
      else await env.PORTAL.delete(`dwgs:${j.jobId}`);
      j.drawings = { publishedAt: Date.now(), version: (j.drawings?.version ?? 0) + 1, title: String(d.title || 'Drawings').slice(0, 120) };
      // What this set was drawn from, for the client's approval of it
      sr(j).drawingsDesign = { ...(d.fingerprint ? { fingerprint: String(d.fingerprint).slice(0, 80) } : {}), ...(d.alt_id ? { altId: String(d.alt_id).slice(0, 60) } : {}), ...(d.alt_name ? { altName: String(d.alt_name).slice(0, 80) } : {}) };
      await putJob(env, j);
      return status(j, url);
    }
    case 'publish_model': {
      // The 3D model in pieces (each call is limited in size): part i of n, base64; the last one puts it together
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job.');
      if (!canSeeDesign(j)) throw new Error('The 3D model goes to the client with the drawings, after the agreement is signed (or with a design draft).');
      const part = Number(a.part), parts = Number(a.parts);
      if (!Number.isInteger(part) || !Number.isInteger(parts) || parts < 1 || parts > 200 || part < 0 || part >= parts) throw new Error('Send the model as part 0 to n-1 of n (at most 200).');
      const bytes = new Uint8Array(b64ToBytes(String(a.data || '')));
      if (!bytes.length || bytes.length > 900_000) throw new Error('Each piece of the model has to be under about 900 KB.');
      await env.PORTAL.put(`glbp:${j.jobId}:${part}`, bytes.buffer as ArrayBuffer, { expirationTtl: 3600 });
      if (part < parts - 1) return { received: part + 1, of: parts };
      const pieces: Uint8Array[] = [];
      for (let i = 0; i < parts; i++) {
        const b = (await env.PORTAL.get(`glbp:${j.jobId}:${i}`, 'arrayBuffer')) as ArrayBuffer | null;
        if (!b) throw new Error(`Piece ${i + 1} of the model is missing; send it again.`);
        pieces.push(new Uint8Array(b));
      }
      const all = new Uint8Array(pieces.reduce((t, b) => t + b.length, 0));
      let at = 0; for (const b of pieces) { all.set(b, at); at += b.length; }
      if (new TextDecoder().decode(all.slice(0, 4)) !== 'glTF') throw new Error('That isn’t a 3D model (glb).');
      await env.PORTAL.put(`glb:${j.jobId}`, all.buffer as ArrayBuffer);
      for (let i = 0; i < parts; i++) await env.PORTAL.delete(`glbp:${j.jobId}:${i}`);
      j.model = { publishedAt: Date.now(), version: (j.model?.version ?? 0) + 1 };
      await putJob(env, j);
      return { ...status(j, url), modelBytes: all.length };
    }
    case 'publish_change_order': {
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job.');
      if (!j.signature || j.cancelled) throw new Error('Change orders are for signed jobs. Before signing, publish a new version of the proposal instead.');
      const title = String(a.title || '').trim().slice(0, 160);
      const lines = (Array.isArray(a.lines) ? (a.lines as { label?: unknown; amount?: unknown }[]) : [])
        .map((l) => ({ label: String(l.label ?? '').trim().slice(0, 300), amount: Math.round(Number(l.amount) * 100) / 100 }))
        .filter((l) => l.label && Number.isFinite(l.amount)).slice(0, 40);
      if (!title || !lines.length) throw new Error('A change order needs a title and at least one line with a price.');
      if ((j.changeOrders?.length ?? 0) >= 60) throw new Error('This job has too many change orders.');
      const amount = Math.round(lines.reduce((t, l) => t + l.amount, 0) * 100) / 100;
      const days = typeof a.days === 'number' && Number.isFinite(a.days) ? Math.max(-60, Math.min(120, Math.round(a.days))) : undefined;
      const hours = days == null && typeof a.hours === 'number' && Number.isFinite(a.hours) && a.hours > 0 ? Math.min(200, Math.round(a.hours * 2) / 2) : undefined;
      const note = String(a.note || '').trim().slice(0, 2000) || undefined;
      const billing = a.billing === 'now' && amount > 0 ? 'now' as const : 'final' as const;
      const number = (j.changeOrders ?? []).reduce((n, c) => Math.max(n, c.number), 0) + 1;
      const refs = (Array.isArray(a.selections) ? (a.selections as Record<string, unknown>[]) : []).slice(0, 20).map((r) => ({ id: String(r.id ?? ''), optionId: String(r.option_id ?? r.optionId ?? '') }));
      const coId = randomToken(9);
      if (refs.length) { const why = linkChangeOrder(j, coId, number, refs); if (why) throw new Error(why); }
      const c: ChangeOrder = { id: coId, number, title, lines, amount, ...(days != null ? { days } : {}), ...(hours != null ? { hours } : {}), ...(note ? { note } : {}), billing, publishedAt: Date.now(), hash: await sha256(JSON.stringify({ title, lines, days, hours, note, billing })) };
      j.changeOrders = [...(j.changeOrders ?? []), c];
      await putJob(env, j);
      return { ...status(j, url), change_order_url: `${url.origin}/p/${j.token}/change/${c.id}` };
    }
    case 'void_change_order': {
      const j = await getJob(env, String(a.job_id || ''));
      const c = j?.changeOrders?.find((x) => x.id === str('id'));
      if (!j || !c) throw new Error('That change order isn’t on this job.');
      if (c.signature) throw new Error('The client already approved it. Make a new change order to undo it.');
      c.voided = Date.now();
      await putJob(env, j);
      return status(j, url);
    }
    case 'reply_comment': {
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job.');
      const text = String(a.text || '').trim().slice(0, 4000);
      if (!text) throw new Error('The reply is empty.');
      const shop = await getShop(env);
      j.comments = [...(j.comments ?? []).map((c) => ({ ...c, read: true })), { id: randomToken(8), at: Date.now(), from: 'shop' as const, name: shop.company[0] || 'CJC Custom Carpentry', text, about: String(a.about || 'proposal').slice(0, 80) }];
      await putJob(env, j);
      return status(j, url);
    }
    case 'mark_comments_read': {
      const j = await getJob(env, String(a.job_id || ''));
      if (!j) throw new Error('No portal page for that job.');
      j.comments = (j.comments ?? []).map((c) => ({ ...c, read: true }));
      await putJob(env, j);
      return status(j, url);
    }
    case 'list_jobs': {
      const out: unknown[] = [];
      let cursor: string | undefined;
      do {
        const page = await env.PORTAL.list({ prefix: 'job:', cursor });
        for (const k of page.keys) { const j = (await env.PORTAL.get(k.name, 'json')) as Job | null; if (j) out.push(status(j, url)); }
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return { jobs: out };
    }
    default: throw new Error(`Unknown tool ${name}`);
  }
}

/** The plain-language parts of a proposal as sent, kept to plain text and numbers. */
function cleanSummary(a: Record<string, unknown>): Pick<Job['proposal'], 'summary' | 'sections' | 'options' | 'pay' | 'ways' | 'pick'> {
  const str = (v: unknown, n = 400) => String(v ?? '').slice(0, n);
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];
  const sm = (a.summary ?? null) as Record<string, unknown> | null;
  const out: Pick<Job['proposal'], 'summary' | 'sections' | 'options' | 'pay' | 'ways' | 'pick'> = {};
  const pk = (a.pick ?? null) as Record<string, unknown> | null;
  const combos = (v: unknown) => Object.fromEntries(Object.entries((v ?? {}) as Record<string, unknown>).slice(0, 63).map(([k, x]) => [k.replace(/[^a-z0-9+-]/g, ''), num(x)]).filter(([k, x]) => k && (x as number) > 0));
  if (pk && num(pk.share) > 0 && num(pk.share) < 1) out.pick = { share: num(pk.share), combos: combos(pk.combos), checkCombos: combos(pk.checkCombos) };
  if (a.ways != null && String(a.ways).trim()) out.ways = str(a.ways, 160).trim();
  const py = (a.pay ?? null) as Record<string, unknown> | null;
  if (py && num(py.discount) > 0 && num(py.discount) < 0.2 && (num(py.checkTotal) > 0 || out.pick)) {
    const oc = (py.optionCheck ?? {}) as Record<string, unknown>;
    out.pay = { discount: num(py.discount), checkTotal: num(py.checkTotal), checkDeposit: num(py.checkDeposit), optionCheck: Object.fromEntries(Object.entries(oc).slice(0, 12).map(([k, v]) => [k.replace(/[^a-z0-9-]/g, ''), num(v)])) };
  }
  if (sm) out.summary = {
    areas: arr(sm.areas).slice(0, 30).map((x) => ({ title: str(x.title, 80), items: arr(x.items).slice(0, 60).map((i) => str(i)) })),
    materials: arr(sm.materials).slice(0, 20).map((x) => ({ label: str(x.label, 60), value: str(x.value, 200) })),
  };
  if (Array.isArray(a.sections)) out.sections = arr(a.sections).slice(0, 20).map((x) => ({ label: str(x.label, 80), price: num(x.price) }));
  if (Array.isArray(a.options)) out.options = arr(a.options).slice(0, 12).map((x) => ({ id: str(x.id, 40).replace(/[^a-z0-9-]/g, '') || 'option', label: str(x.label, 80), price: num(x.price), items: arr(x.items).slice(0, 30).map((i) => str(i)), ...(num(x.share) > 0 && num(x.share) <= 1 ? { share: num(x.share) } : {}) }));
  return out;
}

/** Pull the proposal page's data out of the agreement, where the app tucks it in a comment. */
function readCarried(html: string): { html: string; data: Record<string, unknown> | null } {
  const m = html.match(/<!--CJC-PROPOSAL ([A-Za-z0-9+/=]+) -->/);
  if (!m) return { html, data: null };
  try {
    const bytes = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
    return { html: html.replace(m[0], ''), data: JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown> };
  } catch { return { html: html.replace(m[0], ''), data: null }; }
}

/**
 * The deposit for what was signed: the base's share of the whole, or, when items take their own deposit
 * (built-ins 30%, furniture 50%), each item's share of its price, scaled to the total (a together price
 * for several comes in under their prices added up). A base under picked items keeps its own share.
 */
function depositFor(picked: { price: number; share?: number }[], total: number, share: number, base: number): number {
  if (!picked.some((o) => o.share != null)) return Math.round(total * share);
  const sum = picked.reduce((t, o) => t + o.price, 0);
  const dep = picked.reduce((t, o) => t + o.price * (o.share ?? share), 0);
  const items = total - base;
  return Math.round(base * share + (sum > 0 ? (dep * items) / sum : 0));
}
