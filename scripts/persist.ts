// W8 (CS-658, CS-655): reliable persistence testing for the browser checks.
//
// Why the old checks were intermittent: a page's localStorage writes reach Chromium's browser process
// asynchronously. A check that wrote (or made the app write) and then called page.reload() at once could
// reload before the write was committed, and on file:// each check also raced its own write against the
// app's autosave. Both are test-harness timing, not lost user data — but a check that can't tell the two
// apart can't be trusted either way. This module makes the distinction explicit:
//   • serveBuild: the build is served from a routed http origin (no server, no file://), the way it runs
//     for real; storage then behaves as it does for a user.
//   • committed: proof that a value reached the browser's storage — it is read from a *second* page of the
//     same origin, not from the page that wrote it.
//   • seedOnLoad: test data is put in place by an init script before the app starts, so the app reads it
//     instead of racing it.
//   • verdict: when a value is missing after a reload, says whether storage lost it (app or browser) or the
//     app read it and failed to show it (app), or the check never got it committed (harness).
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { extname, resolve, join } from 'node:path';
import type { BrowserContext, Page } from 'playwright';

// localhost is a secure context (WebCrypto, clipboard), as the deployed https app is; nothing listens on the port:
// every request is answered by the route below. Contexts using it should block service workers.
export const ORIGIN = 'http://localhost:4917';
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.txt': 'text/plain' };

/** Serve a built folder at ORIGIN for every page of this context. Returns the app's URL. */
export async function serveBuild(ctx: BrowserContext, dir = 'dist-preview'): Promise<string> {
  const root = resolve(dir);
  await ctx.route(`${ORIGIN}/**`, async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path === '/__probe') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>probe</title>' });
    const file = join(root, path === '/' ? 'index.html' : path);
    if (!file.startsWith(root) || !existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, contentType: types[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) });
  });
  return `${ORIGIN}/index.html`;
}

/** Read a storage key from a fresh page of the same origin: what the browser has committed, not what the
 *  writing page has cached. Polls until `test` holds or the time runs out. */
export async function committed(ctx: BrowserContext, key: string, test: (v: string | null) => boolean, timeoutMs = 5000, probeUrl = `${ORIGIN}/__probe`): Promise<{ ok: boolean; value: string | null; ms: number }> {
  const probe = await ctx.newPage();
  const t0 = Date.now();
  try {
    await probe.goto(probeUrl);
    let value: string | null = null;
    for (;;) {
      value = await probe.evaluate((k) => localStorage.getItem(k), key);
      if (test(value) || Date.now() - t0 > timeoutMs) break;
      await probe.waitForTimeout(50);
    }
    return { ok: test(value), value, ms: Date.now() - t0 };
  } finally { await probe.close(); }
}

/** Put values into storage before the app's own scripts run on the next load (once). The app reads them
 *  instead of racing them. `patch` merges into a JSON value; a string replaces it. */
export async function seedOnLoad(page: Page, key: string, patch: Record<string, unknown> | string): Promise<void> {
  const token = `seed-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await page.addInitScript(({ key, patch, token }) => {
    // Once: a reload after this one leaves the app's own saves alone
    if (sessionStorage.getItem(token) || localStorage.getItem(token)) return;
    try { sessionStorage.setItem(token, '1'); } catch { /* */ }
    localStorage.setItem(token, '1');
    if (typeof patch === 'string') { localStorage.setItem(key, patch); return; }
    let cur: Record<string, unknown> = {};
    try { cur = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { /* */ }
    localStorage.setItem(key, JSON.stringify({ ...cur, ...patch }));
  }, { key, patch, token });
}

export type Verdict = 'ok' | 'harness: never committed before the reload' | 'storage lost a committed value across the reload' | 'app: stored but not shown';

/** Reload only once `key` is committed, then say where a missing value went. `shown` checks the screen. */
export async function reloadKeeping(page: Page, key: string, test: (v: string | null) => boolean, shown: () => Promise<boolean>): Promise<{ verdict: Verdict; commitMs: number }> {
  const before = await committed(page.context(), key, test);
  if (!before.ok) return { verdict: 'harness: never committed before the reload', commitMs: before.ms };
  await page.reload();
  const after = await page.evaluate((k) => localStorage.getItem(k), key);
  if (!test(after)) return { verdict: 'storage lost a committed value across the reload', commitMs: before.ms };
  return { verdict: (await shown()) ? 'ok' : 'app: stored but not shown', commitMs: before.ms };
}

/** For checks still run from file://: every file:// page shares one storage origin in Chromium, so a blank
 *  local page is a second reader for `committed` (pass it as `probeUrl`). */
export function fileProbe(): string {
  const dir = resolve('node_modules/.cache/persist-probe');
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/probe.html`, '<!doctype html><title>probe</title>');
  return pathToFileURL(`${dir}/probe.html`).href;
}
