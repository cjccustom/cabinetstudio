// Cabinet Studio on the portal's Shop Clock, in a real browser: the built app, its connector calls
// answered by the worker run here (in-memory store). Moving the clock to the portal (entries copied,
// kept), clocking in, a change made on another device showing up, a break, an overlapping correction,
// clocking out. Synthetic jobs only.   npm run build:preview && npm run check:browser-clock
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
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
const env = { PORTAL: KV, SHOP_KEY: 'app-clock-key', CLOCK: { idFromName: () => 'owner', get: () => ({ fetch: (u: string, init?: RequestInit) => dobj.fetch(new Request(u, init)) }) } };
let shopCode = '';
async function tool(name: string, args: Record<string, unknown> = {}) {
  const r = await worker.fetch(new Request(`http://x/${shopCode}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env as never);
  const j = (await r.json()) as { result: { isError?: boolean; structuredContent?: unknown; content: { text: string }[] } };
  if (j.result.isError) throw new Error(j.result.content[0].text);
  return j.result.structuredContent as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const H = 36e5;
const t0 = Math.floor((Date.now() - 30 * H) / 6e4) * 6e4;
const seed = {
  jobs: { jobA: { id: 'jobA', name: 'Synthetic Kitchen', client: 'Test Client', quote: 20000, materials: 6000, estHours: 80, status: 'active', createdAt: t0 } },
  entries: { 'time-old1': { id: 'time-old1', jobId: 'jobA', phase: 'Casework', start: t0, end: t0 + 2 * H }, 'time-old2': { id: 'time-old2', jobId: 'jobA', phase: 'Milling', start: t0 + 2 * H, end: t0 + 3 * H, note: 'from before' } },
  todos: {}, timer: null, rate: 75,
};

(async () => {
  shopCode = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('cjc-portal-connector:app-clock-key')))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.exposeFunction('__portal', async (name: string, input: Record<string, unknown>) => { try { return { ok: true, v: await tool(name, input) }; } catch (e) { return { ok: false, e: (e as Error).message }; } });
  await page.addInitScript((s) => {
    try { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('cabinet-studio.shop.v1', JSON.stringify(s)); localStorage.setItem('cabinet-studio.mode', 'job'); sessionStorage.setItem('seeded', '1'); } } catch { /* fine */ }
    const call = (window as unknown as { __portal: (n: string, i: unknown) => Promise<{ ok: boolean; v?: unknown; e?: string }> }).__portal;
    const mcp = { callTool: async (server: string, name: string, input: Record<string, unknown>) => {
      if (server !== 'CJC Portal') throw Object.assign(new Error('not in this test'), { code: 'server_unavailable' });
      const r = await call(name, input);
      if (!r.ok) throw Object.assign(new Error(r.e), { code: 'tool_error', result: { content: [{ text: r.e }] } });
      return { payload: r.v, content: [] };
    } };
    (window as unknown as { claude: unknown }).claude = { use: async (n: string) => (n === 'mcp' ? mcp : null) };
  }, seed);
  await page.goto(pathToFileURL(resolve('dist-preview/index.html')).href);
  await page.waitForSelector('text=Share the clock with the shop tablet', { timeout: 15000 });
  eq('the portal’s clock is there: Cabinet Studio offers to move the clock', true, true);
  eq('the move waits for a backup', await page.locator('button:has-text("Move the clock to the portal")').isDisabled(), true);
  const downloads: { name: string; text: string }[] = [];
  page.on('download', async (d) => { const p = await d.path(); downloads.push({ name: d.suggestedFilename(), text: p ? (await import('node:fs')).readFileSync(p, 'utf8') : '' }); });
  await page.click('text=Save a backup first');
  await page.waitForSelector('text=Backup saved');
  await page.waitForTimeout(800);
  const json = downloads.find((d) => d.name.endsWith('.json')), csv = downloads.find((d) => d.name.endsWith('.csv'));
  const bk = JSON.parse(json?.text ?? '{}') as { data?: { entries?: Record<string, { start: number; end: number; jobId: string; phase: string }> } };
  eq('the backup: every entry with its exact times, project and activity; and the time log as a spreadsheet', `${Object.keys(bk.data?.entries ?? {}).length}|${bk.data?.entries?.['time-old2']?.start === seed.entries['time-old2'].start}|${bk.data?.entries?.['time-old2']?.phase}|${(csv?.text ?? '').split('\n').length}|${/time-old1/.test(csv?.text ?? '')}`, '2|true|Milling|3|true');
  // As if an earlier try had copied one entry and then lost the connection
  await tool('clock_import', { entries: [seed.entries['time-old1']] });
  await page.click('text=Move the clock to the portal');
  await page.waitForSelector('text=/Moved and checked: all 2 entries/', { timeout: 15000 });
  const ex = await tool('clock_export');
  eq('moved after a half-finished try: no duplicates, the entries exactly as they were', `${ex.entries.length}|${ex.entries.find((e: { id: string }) => e.id === 'time-old2')?.note}|${ex.jobs[0]?.name}`, '2|from before|Synthetic Kitchen');
  eq('…and still kept in Cabinet Studio’s own store', Object.keys(JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.shop.v1'))) ?? '{}').entries ?? {}).length, 2);
  await page.reload();
  await page.waitForSelector('.shop-clock .jobpick:has-text("Shop and business")', { timeout: 15000 }); // drawn only on the portal's clock
  eq('after reloading, it stays on the portal’s clock (the move isn’t offered again)', await page.locator('text=Share the clock with the shop tablet').count(), 0);
  // The portal's state arrives just after the page draws: choose the activity once it has (choosing earlier is redrawn away)
  const ff = page.locator('.shop-clock .chips button:has-text("Face frames")');
  for (let i = 0; i < 30; i++) { if ((await ff.getAttribute('aria-pressed')) !== 'true') await ff.click(); await page.waitForTimeout(600); if ((await ff.getAttribute('aria-pressed')) === 'true') break; }
  await page.click('.shop-clock button:has-text("Clock in")');
  await page.waitForSelector('.shop-clock .pill.live');
  const s1 = await tool('clock_state');
  eq('clocking in from Cabinet Studio runs the portal’s timer', `${s1.timer.jobId}|${s1.timer.activity}|${s1.timer.source}`, 'jobA|Face frames|desktop');
  // Another device (the kiosk) switches the activity: Cabinet Studio follows
  const code = (await tool('clock_devices', { pair: true, label: 'Shop tablet' })).pairing.code;
  const tok = ((await (await worker.fetch(new Request('http://x/clock/api/pair', { method: 'POST', body: JSON.stringify({ code, kind: 'kiosk' }) }), env as never)).json()) as { token: string }).token;
  await page.waitForTimeout(1200);
  await worker.fetch(new Request('http://x/clock/api/op', { method: 'POST', headers: { authorization: `Bearer ${tok}` }, body: JSON.stringify({ opId: 'op-kiosk-1', op: 'switchActivity', activity: 'Finishing' }) }), env as never);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForSelector('.shop-clock .clock-card.running .muted:has-text("Finishing")', { timeout: 10000 });
  eq('a change made on the shop tablet shows in Cabinet Studio', true, true);
  await page.waitForTimeout(1200);
  await page.click('.shop-clock button:has-text("Break")');
  await page.waitForSelector('.shop-clock .pill:has-text("On a break")');
  eq('a break from Cabinet Studio', (await tool('clock_state')).timer.state, 'paused');
  await page.click('.shop-clock button:has-text("Resume")');
  await page.waitForSelector('.shop-clock .pill.live');
  await page.waitForTimeout(1200);
  await page.click('.shop-clock button:text-is("Clock out")'); // exactly: in the evening the card also offers “Clock out at that time”
  await page.waitForSelector('.shop-clock button:has-text("Clock in")');
  const s2 = await tool('clock_state');
  eq('clocked out: no timer; today’s entries came back from the portal', `${s2.timer}|${s2.today.map((e: { phase: string }) => e.phase).join()}`, 'null|Face frames,Finishing,Finishing');
  // A correction that overlaps: said, and the owner chooses
  await page.click('.shop-clock button:has-text("Add time by hand")');
  const day = new Date(t0).toISOString().slice(0, 10);
  const hm = (t: number) => new Date(t).toTimeString().slice(0, 5);
  await page.fill('.shop-clock .entry-form input[type=date]', new Date(t0).toLocaleDateString('en-CA'));
  await page.fill('.shop-clock .entry-form input[aria-label=Start]', hm(t0 + H));
  await page.fill('.shop-clock .entry-form input[aria-label=End]', hm(t0 + 2.5 * H));
  await page.selectOption('.shop-clock .entry-form select[aria-label=Activity]', 'Rework');
  await page.click('.shop-clock .entry-form button:has-text("Add time")');
  await page.waitForSelector('.shop-clock .entry-form .warn:has-text("overlaps")');
  eq('an entry over other time: refused, and said', true, true);
  await page.click('.shop-clock .entry-form button:has-text("Make room")');
  await page.waitForTimeout(800);
  const ex2 = (await tool('clock_export')).entries as { phase: string; start: number; end: number }[];
  const sorted = ex2.filter((e) => e.start < t0 + 4 * H).sort((a, b) => a.start - b.start).map((e) => `${e.phase}:${Math.round((e.start - t0) / 6e4)}-${Math.round((e.end - t0) / 6e4)}`).join(' ');
  eq('…“make room” shortens the others around it', sorted, 'Casework:0-60 Rework:60-150 Milling:150-180');
  eq('no script errors', errors.join(' / '), '');
  void day;
  await browser.close();
  console.log(failed ? `${failed} of ${failed + passed} app clock checks FAILED` : `All ${passed} app clock checks passed`);
  if (failed) process.exit(1);
})();
