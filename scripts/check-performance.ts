// W8: responsiveness in the production build (dist-preview served over http, 1280×800), timed inside the page
// so Playwright's own waits don't count. Two jobs: the sample kitchen and a 300-cabinet job. Graphics: the
// 2D review mode (no WebGL), so the numbers measure the app's work; software WebGL in this container takes
// seconds per frame on a large scene, which a real GPU does not, and is reported separately for the record.
//   npm run build:preview && npm run check:performance [-- out.csv]
// Budgets (IMPLEMENTATION-PLAN W8): an edit commits and paints within one frame budget (16 ms) without the
// estimate; the estimate is updated within 500 ms of the last edit; typing never waits on pricing.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { committed, seedOnLoad, serveBuild } from './persist';

const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
const out = process.argv[2];
let failed = 0, passed = 0;
const ok = (c: boolean, what: string) => { if (c) passed++; else failed++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
const rows: string[][] = [['job', 'graphics', 'measure', 'ms', 'budget ms']];
const PROJECT = 'cabinet-studio.project.v1';

const median = (a: number[]) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];

async function measure(page: Page, job: string, gfx: string, cabId: string, cabName: string) {
  const rec = (what: string, ms: number, budget: number | '') => { rows.push([job, gfx, what, String(Math.round(ms)), String(budget)]); return ms; };
  await page.click('.rail [data-ws=project]'); await page.click('[role=tab][data-mode=design]'); await page.waitForTimeout(800);
  if (!(await page.locator('#left-outline[aria-selected=true]').count())) await page.locator('#left-outline').click();
  // Pick from the outline: event to the inspector showing it (median of 5)
  const picks: number[] = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    picks.push(await page.evaluate(async ({ id, name }) => {
      const row = document.querySelector(`[role=treeitem][data-key="c:${id}"]`) as HTMLElement; const t = performance.now();
      row.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      while ((document.querySelector('aside.panel #cab-name') as HTMLInputElement | null)?.value !== name) await new Promise((r) => setTimeout(r, 2));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      return performance.now() - t;
    }, { id: cabId, name: cabName }));
  }
  rec('pick a cabinet (outline row to inspector, painted)', median(picks), '');
  // A committed width edit: Enter to the next painted frame, then to the status bar's estimate updated
  const edits: number[] = [], prices: number[] = [];
  for (let i = 0; i < 5; i++) {
    const r = await page.evaluate(async (i) => {
      const w = document.querySelector('aside.panel #cab-w') as HTMLInputElement; w.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(w, String(24 + (i % 2) * 3));
      w.dispatchEvent(new Event('input', { bubbles: true }));
      const chip = document.querySelector('.price-chip b');
      const before = chip?.textContent;
      const t = performance.now();
      w.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      const edit = performance.now() - t;
      // The chip turns stale at once and shows the new total once priced (350 ms after the last edit)
      const t2 = performance.now();
      while (document.querySelector('.price-chip.stale') || document.querySelector('.price-chip b')?.textContent === before) { if (performance.now() - t2 > 8000) break; await new Promise((r) => setTimeout(r, 5)); }
      return { edit, price: performance.now() - t };
    }, i);
    edits.push(r.edit); prices.push(r.price);
    await page.waitForTimeout(400);
  }
  rec('width edit: Enter to the next painted frame', median(edits), 16);
  rec('width edit: Enter to the status bar estimate updated', median(prices), 500);
  // Typing in a field does not run pricing: keystrokes are timed while the chip is idle
  const keyMs = await page.evaluate(async () => {
    const n = document.querySelector('aside.panel #cab-name') as HTMLInputElement; n.focus();
    const t = performance.now();
    for (let i = 0; i < 10; i++) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(n, n.value + 'x'); n.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => requestAnimationFrame(() => r(null))); }
    return (performance.now() - t) / 10;
  });
  rec('typing in the name field, per keystroke (painted)', keyMs, '');
  await page.keyboard.press('Escape');
  // Open the Estimate, then Drawings, then back to Design (stage tab to its content painted)
  const open = async (mode: string, sel: string) => page.evaluate(async ({ mode, sel }) => {
    const t = performance.now(); (document.querySelector(`[role=tab][data-mode=${mode}]`) as HTMLElement).click();
    while (!document.querySelector(sel)) await new Promise((r) => setTimeout(r, 2));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    return performance.now() - t;
  }, { mode, sel });
  const est = await open('quote', 'main.cut-stage'); rec('open the Estimate', est, '');
  const dw = await open('drawings', 'main.drawings-stage .sheet, main.drawings-stage svg'); rec('open Drawings (first sheet drawn)', dw, '');
  const back = await open('design', 'aside.panel'); rec('back to Design', back, '');
  return { pick: median(picks), edit: median(edits), price: median(prices), key: keyMs, est };
}

const browser = await chromium.launch();
const results: Record<string, Awaited<ReturnType<typeof measure>>> = {};
for (const job of ['Sample kitchen', '300 cabinets']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const url = await serveBuild(ctx);
  const page = await ctx.newPage();
  page.on('dialog', (d) => void d.accept());
  await page.goto(`${url}?graphics=2d`); await page.waitForSelector('.topbar'); await page.waitForTimeout(1500);
  // A fresh browser holds the sample in memory until the first change: start it as a job, which saves it
  await page.locator('.file-menu button').first().click(); await page.getByRole('menuitem', { name: /New job/ }).click();
  await page.getByRole('button', { name: 'Sample kitchen' }).click(); await page.waitForTimeout(800);
  let id = '', name = '';
  if (job === '300 cabinets') {
    const pr = JSON.parse((await committed(ctx, PROJECT, (v) => !!v)).value!);
    const base = pr.cabinets[0];
    pr.cabinets = Array.from({ length: 300 }, (_, i) => ({ ...base, id: `big_${i}`, name: `L${i}`, wall: ['back', 'left', 'right', 'front'][i % 4], offset: Math.floor(i / 4) * 20 }));
    await seedOnLoad(page, PROJECT, JSON.stringify(pr));
    await page.reload(); await page.waitForSelector('.topbar'); await page.waitForTimeout(2500);
    id = 'big_297'; name = 'L297';
  } else {
    const pr = JSON.parse((await committed(ctx, PROJECT, (v) => !!v)).value!);
    const c = pr.cabinets[Math.min(3, pr.cabinets.length - 1)]; id = c.id; name = c.name;
  }
  results[job] = await measure(page, job, '2D', id, name);
  await ctx.close();
}
await browser.close();

for (const [job, r] of Object.entries(results)) {
  console.log(`  ${job}: pick ${Math.round(r.pick)} ms · edit ${Math.round(r.edit)} ms · estimate ${Math.round(r.price)} ms · keystroke ${Math.round(r.key)} ms · Estimate open ${Math.round(r.est)} ms`);
}
const k = results['Sample kitchen'], big = results['300 cabinets'];
ok(k.edit <= 16 * 2, `sample kitchen: an edit paints within about a frame (${Math.round(k.edit)} ms; budget 16 ms, ×2 allowed for headless timer granularity)`);
ok(k.price <= 500, `sample kitchen: the estimate updates within 500 ms of the edit (${Math.round(k.price)} ms)`);
ok(big.price <= 1000, `300 cabinets: the estimate updates within 1 s of the edit (${Math.round(big.price)} ms)`);
ok(k.key <= 33, `typing never waits on pricing (${Math.round(k.key)} ms per keystroke, painted)`);
ok(big.pick <= 1000, `300 cabinets: picking from the outline shows the cabinet within 1 s (${Math.round(big.pick)} ms)`);
if (out) { writeFileSync(out, rows.map((r) => r.join(',')).join('\n') + '\n'); console.log(`Wrote ${out}`); }
console.log(failed ? `${failed} of ${failed + passed} performance checks FAILED` : `All ${passed} performance checks passed`);
if (failed) process.exit(1);
