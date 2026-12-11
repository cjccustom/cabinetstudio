// W8 (CS-658, CS-655): does what is saved on this device stay saved? Served over http (scripts/persist.ts),
// with every write proven committed from a second page before any reload, so a failure here is the app's
// or the browser's, and says which. Repeated, so an intermittent loss would show.
//   npm run build:preview && npm run check:persistence
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { committed, reloadKeeping, seedOnLoad, serveBuild } from './persist';

const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
const PROJECT = 'cabinet-studio.project.v1', PREFS = 'cabinet-studio.workspace.v1';
const ROUNDS = Number(process.env.ROUNDS ?? 5);
let failed = 0, passed = 0;
const ok = (c: boolean, what: string) => { if (c) passed++; else failed++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
const timings: number[] = [];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const url = await serveBuild(ctx);
const page = await ctx.newPage();
page.on('dialog', (d) => void d.accept());
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?graphics=2d`);
await page.waitForSelector('.topbar');
await page.click('.rail [data-ws=project]'); await page.click('[role=tab][data-mode=design]');
await page.locator('.st-view').click(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
const nameField = async () => {
  if (!(await page.locator('#proj-name').count())) await page.locator('.isec-head', { hasText: /^Project$/ }).click();
  return page.locator('#proj-name');
};

// 1. A design edit is committed, survives a reload and is shown — every round
const verdicts: string[] = [];
for (let i = 1; i <= ROUNDS; i++) {
  const name = `Persistence check ${i} ${Date.now() % 100000}`;
  await (await nameField()).fill(name);
  const r = await reloadKeeping(page, PROJECT, (v) => !!v && JSON.parse(v).name === name,
    async () => { await page.waitForSelector('.topbar'); return (await page.locator('.crumbs .job').innerText()) === name; });
  verdicts.push(r.verdict); timings.push(r.commitMs);
}
ok(verdicts.every((v) => v === 'ok'), `a design edit is committed, kept through a reload and shown, ${ROUNDS} of ${ROUNDS} times (${[...new Set(verdicts)].join('; ')})`);
const slowest = Math.max(...timings);
ok(slowest < 1000, `each edit reached the browser's storage within 1 s (slowest ${slowest} ms, as read from a second page)`);

// 2. Workspace preferences (the W3 "folded panels stay folded" case) — every round
await page.click('.rail [data-ws=project]'); await page.click('[role=tab][data-mode=design]');
const prefVerdicts: string[] = [];
for (let i = 1; i <= ROUNDS; i++) {
  await page.locator('.st-view').click(); await page.keyboard.press('Escape');
  const wasOpen = !(await page.locator('.app.left-closed').count());
  await page.keyboard.press('[');
  const want = !wasOpen;
  const r = await reloadKeeping(page, PREFS, (v) => !!v && JSON.parse(v).leftOpen === want,
    async () => { await page.waitForSelector('.topbar'); return !!(await page.locator('.app.left-closed').count()) === !want; });
  prefVerdicts.push(r.verdict);
}
ok(prefVerdicts.every((v) => v === 'ok'), `the left panel's open/shut state is kept through a reload, ${ROUNDS} of ${ROUNDS} times (${[...new Set(prefVerdicts)].join('; ')})`);
if (await page.locator('.app.left-closed').count()) await page.keyboard.press('[');

// 3. Data put in place before the app starts is read, not raced (the browser-design cover-note case)
const notes = Array.from({ length: 120 }, (_, i) => `Note line ${i + 1}: verify this on site before fabrication.`).join('\n');
const cur = JSON.parse((await committed(ctx, PROJECT, (v) => !!v)).value!);
await seedOnLoad(page, PROJECT, { ...cur, drawings: { ...(cur.drawings ?? {}), notes } });
await page.reload(); await page.waitForSelector('.topbar');
await (await nameField()).fill(`${cur.name} (seeded)`);
const seeded = await committed(ctx, PROJECT, (v) => !!v && /Note line 120/.test(v) && /\(seeded\)/.test(v));
ok(seeded.ok, 'seeded data is read by the app and kept by its next save (no race with the autosave)');
await page.reload(); await page.waitForSelector('.topbar');
ok(/Note line 120/.test((await committed(ctx, PROJECT, (v) => !!v)).value ?? ''), 'and it is still there after a second reload (the seed runs once)');

// 4. Two windows: a save in the other one is noticed here
const other = await ctx.newPage();
await other.goto(`${url}?graphics=2d`); await other.waitForSelector('.topbar');
await other.click('.rail [data-ws=project]'); await other.click('[role=tab][data-mode=design]');
if (!(await other.locator('#proj-name').count())) await other.locator('.isec-head', { hasText: /^Project$/ }).click();
await other.locator('#proj-name').fill('Edited in the other window');
await page.waitForSelector('.save-status :text("Changed in another window")', { timeout: 5000 }).catch(() => undefined);
ok(await page.locator('.save-status', { hasText: 'Changed in another window' }).count() === 1, 'a save in another window shows "Changed in another window" here');
ok(await other.locator('.save-status', { hasText: 'Changed in another window' }).count() === 0, 'the window that saved shows no warning');
// W9 stage 6: a change here no longer saves over the other window's newer copy; it is kept aside until chosen
const stored = async () => JSON.parse((await page.evaluate((k) => localStorage.getItem(k), PROJECT)) ?? '{}');
const snaps = async () => JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.snapshots.v1'))) ?? '[]') as { reason: string; json: string }[];
await (await nameField()).fill('Edited here, after the other window');
await page.waitForTimeout(400);
ok((await stored()).name === 'Edited in the other window', 'a change in the stale window does not save over the other window’s newer copy');
ok(await page.locator('.save-status', { hasText: 'not saved here' }).count() === 1 && await page.locator('.save-status button', { hasText: 'Use the newer version' }).count() === 1, 'the stale window says it isn’t saving and offers both versions');
ok((await snaps()).some((x) => /another window saved first/.test(x.reason) && JSON.parse(x.json).name === 'Edited here, after the other window'), 'this window’s unsaved work is kept as a recovery copy');
ok(JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.unsaved-window.v1'))) ?? '{}').project?.name === 'Edited here, after the other window', '…and its latest version is kept aside too');
await page.locator('.save-status button', { hasText: 'Use the newer version' }).click(); await page.waitForTimeout(400);
ok((await (await nameField()).inputValue()) === 'Edited in the other window' && (await stored()).name === 'Edited in the other window' && await page.locator('.save-status', { hasText: 'Changed in another window' }).count() === 0, '“Use the newer version” loads the other window’s copy; nothing is overwritten');
ok((await snaps()).some((x) => JSON.parse(x.json).name === 'Edited here, after the other window'), '…and this window’s version stays in the recovery copies (no data lost)');
await (await nameField()).fill('Saved normally afterwards'); await page.waitForTimeout(300);
ok((await stored()).name === 'Saved normally afterwards', 'after choosing, this window saves normally again');
// The other way: keep this window's version, explicitly
ok(await other.locator('.save-status', { hasText: 'Changed in another window' }).count() === 1, 'the other window, now the stale one, is told in turn');
await other.reload(); await other.waitForSelector('.topbar');
await other.click('.rail [data-ws=project]'); await other.click('[role=tab][data-mode=design]');
if (!(await other.locator('#proj-name').count())) await other.locator('.isec-head', { hasText: /^Project$/ }).click();
await other.locator('#proj-name').fill('Other window, second edit'); await page.waitForTimeout(400);
await (await nameField()).fill('This window wins'); await page.waitForTimeout(400);
ok((await stored()).name === 'Other window, second edit', 'a second conflict is refused the same way');
await page.locator('.save-status button', { hasText: 'Keep this window’s' }).click(); await page.waitForTimeout(300);
ok((await stored()).name === 'This window wins' && await page.locator('.save-status', { hasText: 'not saved here' }).count() === 0, '“Keep this window’s” saves over it only when asked (confirmed)');
await other.close();

// 5. Storage that refuses writes: said on screen, never silently
const blocked = await ctx.newPage();
await blocked.addInitScript(() => {
  const real = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k: string, v: string) { if (k === 'cabinet-studio.project.v1' && (window as unknown as { __full?: boolean }).__full) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } return real.call(this, k, v); };
});
await blocked.goto(`${url}?graphics=2d`); await blocked.waitForSelector('.topbar');
await blocked.evaluate(() => { (window as unknown as { __full?: boolean }).__full = true; });
await blocked.click('.rail [data-ws=project]'); await blocked.click('[role=tab][data-mode=design]');
if (!(await blocked.locator('#proj-name').count())) await blocked.locator('.isec-head', { hasText: /^Project$/ }).click();
await blocked.locator('#proj-name').fill('Not kept');
ok(await blocked.locator('.save-status', { hasText: 'Not kept on this device' }).count() === 1, 'a full device says "Not kept on this device" instead of losing the change silently');
await blocked.close();

ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(' | ')})`);
await browser.close();
console.log(`Commit times (ms, ${timings.length} edits): ${timings.join(', ')}`);
console.log(failed ? `${failed} of ${failed + passed} persistence checks FAILED` : `All ${passed} persistence checks passed`);
if (failed) process.exit(1);
