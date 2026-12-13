// The artifact's saved copy in a real browser (RC3 Safari save loss). Safari keeps a cross-site frame's storage only
// for the browsing session, so quitting it empties localStorage and IndexedDB. Here a fresh browser context is that
// restart: nothing on the device, while the artifact's database (a stand-in kept in this process, so it outlives
// every context) still holds the saved copy. A made-up design only.
//
//   npm run build:preview && npm run check:artifact-save
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HEAD } from '../src/model/artifactCopy';
import { fileMenu } from './nav';

let failed = 0, passed = 0;
const check = (what: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); };

/** The artifact database stand-in: documents by path, leases, and switches to make it fail. */
const store = { docs: new Map<string, string>(), leases: new Map<string, { holder: string; until: number }>(), down: false, writes: 0 };
function dbCall(op: string, path: string, body: string | null, holder: string | null): string {
  if (store.down && op !== 'get') return JSON.stringify({ error: 'unavailable' });
  if (op === 'get') { const v = store.docs.get(path); return JSON.stringify({ exists: v != null, data: v != null ? JSON.parse(v) : null }); }
  if (op === 'set') {
    if (new TextEncoder().encode(body!).length > 256 * 1024) return JSON.stringify({ error: 'invalid_argument' });
    store.docs.set(path, body!); store.writes++; return '{}';
  }
  if (op === 'delete') { store.docs.delete(path); return '{}'; }
  if (op === 'acquire') {
    const l = store.leases.get(path), now = Date.now();
    if (l && l.until > now && l.holder !== holder) return JSON.stringify({ acquired: false });
    store.leases.set(path, { holder: holder!, until: now + 30_000 }); return JSON.stringify({ acquired: true });
  }
  return '{}';
}

/** In the page: window.claude.use('db') backed by dbCall; every other capability absent. `noDb` serves none. */
function runtime(o: { noDb: boolean }) {
  const call = (window as unknown as { __db(op: string, path: string, body: string | null, holder: string | null): Promise<string> }).__db;
  const run = async (op: string, path: string, body: unknown = null, holder: string | null = null) => {
    const r = JSON.parse(await call(op, path, body == null ? null : JSON.stringify(body), holder));
    if (r.error) throw Object.assign(new Error(r.error), { code: r.error });
    return r;
  };
  const doc = (path: string) => ({
    get: async () => { const r = await run('get', path); return { exists: r.exists, data: () => r.data ?? undefined, metadata: { fromCache: false, hasPendingWrites: false } }; },
    set: async (d: unknown) => { await run('set', path, d); },
    delete: async () => { await run('delete', path); },
    acquire: async (a: { holder: string }) => run('acquire', path, null, a.holder),
    onSnapshot: (next: (s: unknown) => void) => { void doc(path).get().then(next, () => undefined); return () => undefined; },
  });
  const db = { doc, collection: () => ({ onSnapshot: (next: (s: unknown) => void) => { next({ docs: [], size: 0, empty: true }); return () => undefined; } }) };
  (window as unknown as { claude: unknown }).claude = { use: async (n: string) => (n === 'db' && !o.noDb ? db : null) };
}

async function main() {
  const file = pathToFileURL(resolve('dist-preview/index.html'));
  if (!existsSync(file)) { console.log('Build first: npm run build:preview'); process.exit(1); }
  const require = createRequire(resolve('package.json'));
  const pw = require('playwright') as typeof import('playwright');
  const shell = existsSync('/opt/pw-browsers') ? readdirSync('/opt/pw-browsers').find((d) => /^chromium_headless_shell-\d/.test(d)) : undefined;
  let exe: string | undefined;
  try { exe = process.env.PW_CHROMIUM ?? (shell ? readdirSync(`/opt/pw-browsers/${shell}`).map((d) => `/opt/pw-browsers/${shell}/${d}/headless_shell`).find((f) => existsSync(f)) : undefined); } catch { exe = undefined; }
  const browser = await pw.chromium.launch(exe ? { executablePath: exe } : {});
  // Served over http, not file://, so a device's storage can be carried from one session to the next
  const html = readFileSync(resolve('dist-preview/index.html'));
  const server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

  /** A browser session: its own storage (empty unless given), the shared stand-in database. */
  const session = async (o: { noDb?: boolean; storage?: Awaited<ReturnType<import('playwright').BrowserContext['storageState']>> } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, storageState: o.storage });
    await ctx.exposeFunction('__db', dbCall);
    await ctx.addInitScript(runtime, { noDb: !!o.noDb });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    if (process.env.DBG) page.on('console', (m) => console.log('  console:', m.text().slice(0, 200)));
    await page.goto(url);
    await page.waitForTimeout(1500);
    const state = () => page.locator('[data-artifact-save]').first().getAttribute('data-artifact-save').catch(() => null);
    /** Wait until the state is `want` and stays so for 2.5 s (longer than the save's 1.2 s pause), then report it. */
    const settle = async (want = 'saved') => {
      let since = 0;
      for (let i = 0; i < 200; i++) {
        const s = await state();
        if (s === want) { if (!since) since = Date.now(); else if (Date.now() - since >= 2500) return s; } else since = 0;
        await page.waitForTimeout(100);
      }
      return state();
    };
    const project = () => page.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? 'null'));
    const status = () => page.locator('.save-status').innerText();
    /** Rename the first cabinet through Project file (the normal commit and save path). */
    const rename = async (to: string) => {
      await fileMenu(page, /^Project file/);
      const p = JSON.parse(await page.locator('#pf-text').inputValue());
      p.cabinets[0].name = to;
      await page.locator('#pf-text').fill(JSON.stringify(p));
      await page.getByRole('button', { name: 'Open pasted project' }).click();
      await page.keyboard.press('Escape').catch(() => undefined);
    };
    const shown = () => page.evaluate(() => document.body.innerText);
    /** Wait until the saved copy (the stand-in, outside the page) holds text and the status says Saved. */
    const savedWith = async (text: string) => {
      for (let i = 0; i < 150 && ![...store.docs.entries()].some(([k, v]) => k.startsWith(`${HEAD}/parts/`) && v.includes(text)); i++) await page.waitForTimeout(100);
      return settle();
    };
    return { ctx, page, errors, state, settle, savedWith, project, status, rename, shown };
  };
  const NAME = 'W1 RC3 persistence fixture';

  // 1. The failure Codex reproduced: rename, quit (storage gone), reopen
  {
    const a = await session();
    check('first start with an artifact database: the design is saved there', (await a.settle()) === 'saved', String(await a.state()));
    check('the status says Saved, not a browser-draft label', /Saved/.test(await a.status()) && !/Browser|On this device/.test(await a.status()), await a.status());
    await a.rename(NAME);
    const during = await a.state();
    check('right after the change the status says it is still saving', during === 'saving' || during === 'saved', String(during));
    check('the change reaches the saved copy', (await a.savedWith(NAME)) === 'saved');
    check('the saved copy holds the rename', [...store.docs.entries()].some(([k, v]) => k.startsWith(`${HEAD}/parts/`) && v.includes(NAME)));
    check('no page errors', a.errors.length === 0, a.errors.join(' | '));
    await a.ctx.close();

    const b = await session(); // Safari quit and relaunched: nothing on the device
    check('after a restart with empty storage the saved copy is opened', (await b.settle()) === 'saved', String(await b.state()));
    const p = await b.project();
    check('the reopened design has the rename', p?.cabinets?.[0]?.name === NAME, String(p?.cabinets?.[0]?.name));
    check('and it is shown', (await b.shown()).includes(NAME));
    check('no page errors after restart', b.errors.length === 0, b.errors.join(' | '));
    // File › Storage check: shown in the page (Safari doesn't reliably show alert() from a cross-site frame), yes/no facts only
    let native = false;
    b.page.on('dialog', (d) => { native = true; void d.dismiss(); });
    await b.page.getByRole('button', { name: 'File' }).click();
    await b.page.getByRole('button', { name: 'Storage check' }).click();
    const dialog = b.page.getByRole('dialog', { name: 'Storage check' });
    await dialog.locator('dd').first().waitFor({ timeout: 5000 }).catch(() => undefined);
    const report = await dialog.innerText().catch(() => '');
    check('the storage check opens in the page, with no native dialog', !native && /Design opened from/.test(report), report.replace(/\n/g, ' | '));
    check('the storage check says the design was opened from the artifact', /Design opened from\s*artifact/.test(report));
    check('…that the saved copy matches this device', /Saved copy matches this device\s*yes/.test(report));
    check('…and carries no design content', !report.includes(NAME));
    await dialog.getByRole('button', { name: 'Close' }).click();
    await b.ctx.close();
  }

  // 2. The status never claims a save that didn't happen
  {
    const c = await session();
    await c.settle();
    store.down = true;
    await c.rename('W1 while the saved copy is unreachable');
    check('when the saved copy can’t be reached the status says Not saved', (await c.settle('failed')) === 'failed', String(await c.state()));
    check('…with a retry', /Not saved · retry/.test(await c.status()), await c.status());
    let asked = false;
    c.page.on('dialog', (d) => { asked = d.type() === 'beforeunload'; void d.dismiss(); });
    await c.page.close({ runBeforeUnload: true });
    await new Promise((r) => setTimeout(r, 500));
    check('leaving with an unsaved change asks first', asked);
    store.down = false;
    await c.ctx.close();
  }

  // 3. Another device saved since this one last saw it, nothing new here: open the newer version
  {
    const a = await session();
    await a.settle();
    await a.rename('W1 from this device');
    await a.savedWith('W1 from this device');
    const storage = await a.ctx.storageState(); // this device's storage, with nothing unsaved
    check('this device’s storage is carried to its next session', storage.origins.some((o) => o.localStorage.some((i) => i.name === 'cabinet-studio.artifact.base')));
    await a.ctx.close();
    const other = await session();
    await other.settle();
    await other.rename('W1 from the other device');
    await other.savedWith('W1 from the other device');
    await other.ctx.close();
    const back = await session({ storage });
    check('a device with nothing new opens the newer saved version', (await back.settle()) === 'saved' && (await back.project())?.cabinets?.[0]?.name === 'W1 from the other device', String((await back.project())?.cabinets?.[0]?.name));
    await back.ctx.close();
  }

  // 4. Both changed: neither is saved over the other, and the person chooses
  {
    const a = await session();
    await a.settle();
    const storage = await a.ctx.storageState();
    await a.ctx.close();
    const other = await session();
    await other.settle();
    await other.rename('W1 saved from the other device');
    await other.savedWith('W1 saved from the other device');
    await other.ctx.close();
    // This device changed too, offline from the saved copy (its device copy differs, its base is the older revision)
    const changed = JSON.parse(JSON.stringify(storage)) as typeof storage;
    let edited = 0;
    for (const o of changed.origins) for (const it of o.localStorage) if (it.name === 'cabinet-studio.project.v1') { const p = JSON.parse(it.value); p.cabinets[0].name = 'W1 changed on this device'; it.value = JSON.stringify(p); edited++; }
    check('this device’s own change is in its storage', edited === 1);
    const here = await session({ storage: changed });
    check('both changed: the status asks instead of saving over either', (await here.settle('conflict')) === 'conflict', String(await here.state()));
    check('…this device’s version stays open', (await here.project())?.cabinets?.[0]?.name === 'W1 changed on this device');
    check('…the other device’s version is still the saved copy', [...store.docs.values()].some((v) => v.includes('W1 saved from the other device')));
    await here.page.getByRole('button', { name: 'Open that version' }).click();
    check('choosing the other version opens it', (await here.settle()) === 'saved' && (await here.project())?.cabinets?.[0]?.name === 'W1 saved from the other device');
    const recovery = await here.page.evaluate(() => localStorage.getItem('cabinet-studio.snapshots.v1') ?? '');
    check('…and this device’s version is kept as a recovery copy', recovery.includes('W1 changed on this device'));
    await here.ctx.close();
  }

  // 5. A saved copy that doesn't verify is never opened
  {
    for (const [k, v] of store.docs) if (k.startsWith(`${HEAD}/parts/`)) store.docs.set(k, v.replace('W1', 'X1'));
    const d = await session();
    check('a damaged saved copy is refused', (await d.settle('damaged')) === 'damaged', String(await d.state()));
    check('…and says so', /Saved copy unreadable/.test(await d.status()), await d.status());
    check('…with a way to save this device’s version', await d.page.getByRole('button', { name: 'Keep this device’s' }).isVisible());
    await d.page.getByRole('button', { name: 'Keep this device’s' }).click();
    check('…which asks in the page before replacing the saved copy', await d.page.getByRole('button', { name: 'Replace it' }).isVisible());
    await d.page.getByRole('button', { name: 'Replace it' }).click();
    check('…and then saves this device’s version over it', (await d.settle()) === 'saved' && [...store.docs.entries()].some(([k, v]) => k.startsWith(`${HEAD}/parts/`) && !v.includes('X1')));
    await d.ctx.close();
  }

  // 6. Without an artifact database (a local file): the device copy, as before
  {
    const n = await session({ noDb: true });
    check('without a database the status names the browser copy (Codex d441b96)', /Browser working copy|Browser draft/.test(await n.status()), await n.status());
    check('…and shows no artifact save state', (await n.state()) === null);
    await n.ctx.close();
  }

  await browser.close();
  server.close();
  console.log(`${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}
void main();
