// Presenting in a real browser (the built app): setting up a presentation, downloading the package
// and reading it back, presenting full screen with prices and upgrades, and switching between design
// alternatives in 3D with the camera where it was. Sample kitchen, a fictional customer.
//   npm run build:preview && npm run check:browser-present
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { addAlt } from '../src/model/alternatives';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };

(async () => {
  let p = normalize(sampleProject());
  p = { ...p, name: 'Presentation test', client: { ...(p.client ?? {}), first: 'Fictional', last: 'Customer' } as never };
  p = addAlt(p, 'Stained walnut');
  p = { ...p, settings: { ...p.settings, finish: 'stain', woodSpecies: 'Walnut', pullFinish: 'polished-brass' } };
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((proj) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('cabinet-studio.project.v1', JSON.stringify(proj)); localStorage.setItem('cabinet-studio.mode', 'render'); sessionStorage.setItem('seeded', '1'); } }, p);
  await page.goto(pathToFileURL(resolve('dist-preview/index.html')).href);
  await page.waitForSelector('text=Presentation', { timeout: 15000 });
  eq('the Rendering tab has the presentation set-up, with both designs to choose from', await page.locator('fieldset:has-text("Design alternatives") input[type=checkbox]').count(), 2);
  await page.fill('textarea[placeholder^="What we heard"]', 'You asked for a warmer kitchen with more drawers.');
  const dl = page.waitForEvent('download');
  await page.click('button:has-text("Download presentation")');
  const file = await (await dl).path();
  const html = file ? readFileSync(file, 'utf8') : '';
  eq('the package downloads: both designs, prices, the comparison, the notes, elevations', [html.includes('Stained walnut'), /\$\d{1,3}(,\d{3})+/.test(html), html.includes('Side by side'), html.includes('warmer kitchen'), html.includes('<svg')].join(), 'true,true,true,true,true');
  eq('…and nothing internal in it', /\b(margin|markup|labor rate|overhead|hours)\b/i.test(html.replace(/<style>[\s\S]*?<\/style>/, '')), false);
  await page.click('button.primary:has-text("Present")');
  await page.waitForSelector('.present');
  eq('presenting: full screen, with the designs to switch between', await page.locator('.present-tools [role=group] button').count(), 2);
  await page.click('.present-bar button:has-text("Side by side")');
  eq('side by side: finish, doors, hardware, tops, lighting and price for each design', (await page.locator('.present-cmp th').allTextContents()).filter((t) => /Finish|Doors|Hardware|Tops|Lighting|Price/.test(t)).length, 6);
  await page.click('.present-bar button:has-text("Price")');
  eq('prices: one per design', await page.locator('.present-price').count(), 2);
  eq('the notes for the customer are there', /warmer kitchen/.test(await page.locator('.present-notes').textContent() ?? ''), true);
  await page.click('.present-bar button:has-text("3D")');
  await page.waitForTimeout(800);
  const before = await page.locator('.present-tools [role=group] button[aria-pressed=true]').textContent();
  await page.locator('.present-tools [role=group] button[aria-pressed=false]').click();
  await page.waitForTimeout(800);
  const after = await page.locator('.present-tools [role=group] button[aria-pressed=true]').textContent();
  eq('switching designs in 3D', before !== after, true);
  await page.click('.present-bar button:has-text("Exit")');
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.project.v1'))) ?? '{}') as { presentations?: { how: string }[] };
  eq('the presentations are noted on the job (the package and in person)', (saved.presentations ?? []).map((x) => x.how).join(), 'package,in person');
  eq('no script errors', errors.join(' / '), '');
  await browser.close();
  console.log(failed ? `${failed} of ${failed + passed} presentation checks FAILED` : `All ${passed} presentation checks passed`);
  if (failed) process.exit(1);
})();
