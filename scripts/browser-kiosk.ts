// The Shop Clock kiosk in a real browser (Chromium), against the worker run here with an in-memory
// store: pairing, one-tap switching, a break, going offline and making changes, coming back, a
// forgotten timer, the page closed and opened again, a phone-sized screen. Synthetic projects only.
//   npm run check:kiosk
import http from 'node:http';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import worker from '../portal/src/worker';
import { ShopClock } from '../portal/src/clockDO';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };

const kv = new Map<string, string>();
const KV = {
  async get(k: string, t?: string) { const v = kv.get(k); if (v == null) return null; return t === 'json' ? JSON.parse(v) : v; },
  async getWithMetadata(k: string) { return { value: kv.get(k) ?? null, metadata: null }; },
  async put(k: string, v: string) { kv.set(k, v); },
  async delete(k: string) { kv.delete(k); },
  async list({ prefix }: { prefix: string }) { return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
};
const m = new Map<string, unknown>();
const store = {
  async get<T>(k: string) { const v = m.get(k); return v === undefined ? undefined : (structuredClone(v) as T); },
  async put<T>(k: string, v: T) { m.set(k, structuredClone(v)); },
  async delete(k: string) { return m.delete(k); },
  async list<T>({ prefix }: { prefix: string }) { return new Map([...m.entries()].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v) as T])); },
};
const dobj = new ShopClock({ storage: store });
const env = { PORTAL: KV, SHOP_KEY: 'kiosk-test-key', CLOCK: { idFromName: () => 'owner', get: () => ({ fetch: (u: string, init?: RequestInit) => dobj.fetch(new Request(u, init)) }) } };
let down = false;
const server = http.createServer(async (req, res) => {
  if (down && req.url?.startsWith('/clock/api/')) { req.socket.destroy(); return; }
  const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
  const r = await worker.fetch(new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks) }), env as never);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
});
let port = 0;

(async () => {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => { port = (server.address() as { port: number }).port; ok(); }));
  const shopCode = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('cjc-portal-connector:kiosk-test-key')))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
  const tool = async (name: string, args: Record<string, unknown> = {}) => { const r = await worker.fetch(new Request(`http://x/${shopCode}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env as never); return ((await r.json()) as { result: { structuredContent: Record<string, any> } }).result.structuredContent; }; // eslint-disable-line @typescript-eslint/no-explicit-any
  await tool('clock_sync_jobs', { jobs: [{ id: 'jobA', name: 'Synthetic Kitchen', client: 'Test Client', status: 'active' }, { id: 'jobB', name: 'Synthetic Library', status: 'active' }] });
  const code = (await tool('clock_devices', { pair: true, label: 'Shop tablet' })).pairing.code as string;

  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const url = `http://127.0.0.1:${port}/clock`;
  await page.goto(url);
  eq('unpaired: asks for the pairing code', await page.locator('#code').isVisible(), true);
  await page.fill('#code', 'WRONG123'); await page.click('#pair');
  await page.waitForSelector('#perr:has-text("isn’t right")');
  eq('a wrong code: said, plainly', true, true);
  await page.fill('#code', code); await page.fill('#name', 'Shop tablet'); await page.click('#pair');
  await page.waitForSelector('text=Not clocked in');
  eq('paired: the clock, not clocked in', true, true);
  await page.click('button[data-a="proj"]');
  await page.click('button[data-j="jobA"]');
  await page.waitForSelector('text=Activities');
  await page.click('.sheet button[data-act="Casework"]');
  await page.waitForSelector('.now.running');
  const state = async () => (await tool('clock_state')) as { timer: { jobId: string; activity: string; state: string } | null; today: { phase: string }[] };
  await page.waitForTimeout(400);
  eq('pick a project, then an activity: the portal’s timer is running', `${(await state()).timer?.jobId}|${(await state()).timer?.activity}`, 'jobA|Casework');
  eq('the project, the activity and the time, big', `${await page.locator('.proj').textContent()}|${await page.locator('.act').textContent()}|${/^\d+:\d\d:\d\d$/.test((await page.locator('.elapsed').textContent()) ?? '')}`, 'Synthetic Kitchen|Assembly|true');
  await page.waitForTimeout(1200);
  await page.click('.grid button[data-act="Face frames"]');
  await page.waitForTimeout(500);
  const s2 = await state();
  eq('one tap switches the activity; the project carries on; the last one ended', `${s2.timer?.activity}|${s2.timer?.jobId}|${s2.today.map((e) => e.phase).join()}`, 'Face frames|jobA|Casework');
  await page.waitForTimeout(1200);
  await page.click('button[data-a="break"]');
  await page.waitForSelector('text=On a break');
  eq('a break', (await state()).timer?.state, 'paused');
  await page.click('button[data-a="resume"]');
  await page.waitForSelector('.now.running');
  await page.waitForTimeout(1200);

  // Offline: two changes on the tablet, then the connection comes back
  down = true;
  await page.click('.grid button[data-act="Finishing"]');
  await page.waitForTimeout(1200);
  await page.click('.grid button[data-act="Install"]');
  await page.waitForSelector('.net.off');
  eq('offline: the screen follows at once and says the changes are waiting', `${await page.locator('.act').textContent()}|${/2 waiting/.test((await page.locator('.net').textContent()) ?? '')}`, 'Installation|true');
  eq('…the portal hasn’t seen them yet', (await state()).timer?.activity, 'Face frames');
  await page.reload();
  await page.waitForSelector('.net');
  eq('closed and opened again while offline: the waiting changes are still there', `${await page.locator('.act').textContent()}|${/2 waiting/.test((await page.locator('.net').textContent()) ?? '')}`, 'Installation|true');
  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForSelector('.net:not(.off)');
  await page.waitForTimeout(400);
  const s3 = await state();
  eq('back online: the changes reach the portal, in order, at the times they were made', `${s3.timer?.activity}|${s3.today.map((e) => e.phase).join()}`, 'Install|Casework,Face frames,Face frames,Finishing');
  eq('…and nothing is waiting', /waiting/.test((await page.locator('.net').textContent()) ?? ''), false);

  // Another device changes the clock: the tablet follows within its refresh
  await tool('clock_op', { op: 'switchActivity', op_id: 'op-desk-1', activity: 'Rework' });
  await page.waitForFunction(() => document.querySelector('.act')?.textContent === 'Rework', undefined, { timeout: 15000 });
  eq('a change from Cabinet Studio shows on the tablet', await page.locator('.act').textContent(), 'Rework');

  // A forgotten timer: started 11 hours ago on another device
  await tool('clock_op', { op: 'switchJob', op_id: 'op-desk-2', job_id: 'jobB' });
  // As if it had been started on another device 11 hours ago and forgotten
  m.set('timer', { ...(m.get('timer') as object), since: Date.now() - 11 * 36e5, day: Date.now() - 11 * 36e5 });
  m.set('meta', { ...(m.get('meta') as object), transitions: [{ at: Date.now() - 11 * 36e5, op: 'start', opId: 'op-old' }], stoppedAt: undefined });
  await page.reload();
  await page.waitForSelector('.alert');
  eq('a forgotten timer is pointed out', /still working/i.test((await page.locator('.alert b').textContent()) ?? ''), true);
  await page.click('button[data-a="stopat"]');
  await page.fill('#tm', new Date(Date.now() - 3 * 36e5).toTimeString().slice(0, 5));
  await page.click('.sheet #ok');
  await page.waitForSelector('text=Not clocked in');
  await page.waitForTimeout(400);
  const s4 = await state();
  const out = (await tool('clock_entries', { from: Date.now() - 12 * 36e5, to: Date.now() })).entries as { jobId: string; end: number }[];
  const forgotten = out.find((e) => e.jobId === 'jobB')!;
  eq('…clocked out at the time given, not now', `${s4.timer}|${Math.round((Date.now() - forgotten.end) / 36e5)}`, 'null|3');

  // A phone-sized screen
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await phone.goto(url);
  await phone.evaluate((t) => localStorage.setItem('shopclock.token', t), await page.evaluate(() => localStorage.getItem('shopclock.token') ?? ''));
  await phone.reload();
  await phone.waitForSelector('.grid button');
  const sizes = await phone.$$eval('.grid button, .ctl button', (bs) => bs.map((b) => b.getBoundingClientRect().height));
  eq('on a phone: every button is at least 64 points tall', Math.min(...sizes) >= 64, true);
  eq('…and nothing scrolls sideways', await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await phone.screenshot({ path: 'node_modules/.cache/kiosk-phone.png' });
  await page.screenshot({ path: 'node_modules/.cache/kiosk-tablet.png' });
  eq('no script errors', errors.join(' / '), '');
  await browser.close(); server.close();
  console.log(failed ? `${failed} of ${failed + passed} kiosk checks FAILED` : `All ${passed} kiosk checks passed`);
  if (failed) process.exit(1);
})();
