// Cabinet Studio with no WebGL at all (Chromium started with its 3D APIs disabled, as in a browser
// that can't make a graphics context): it opens, says why the 3D is off with what the browser reported,
// shows the plan and elevations instead, cabinets can be picked from a list and edited (one, or a
// group), every tab opens without a script error, furniture and Present mode fall back to drawings,
// and renders say why they can't run. Then the review setting (?graphics=2d) on a normal browser.
//   npm run build:preview && npm run check:browser-2d
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };
const TABS = ['Dashboard', 'Clients', 'Design', 'Sheet cutlist', 'Solid wood', 'Quote', 'Drawings', 'Rendering', 'Part builder', 'Furniture builder', 'Job & clock', 'Money', 'Business'];

(async () => {
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const p = { ...normalize(sampleProject()), name: 'No-WebGL check', client: { first: 'Fictional', last: 'Tester' } as never };
  const seed = (page: import('playwright').Page, mode = 'design') => page.addInitScript(([proj, m]) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('cabinet-studio.project.v1', proj as string); localStorage.setItem('cabinet-studio.mode', m as string); sessionStorage.setItem('seeded', '1'); } }, [JSON.stringify(p), mode]);
  const url = pathToFileURL(resolve('dist-preview/index.html')).href;

  // 1. A browser with no WebGL
  const browser = await chromium.launch({ args: ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await seed(page);
  await page.goto(url);
  await page.waitForSelector('.graphics-note', { timeout: 20000 });
  eq('no WebGL: the design opens in 2D, saying why', /Showing the design in 2D[\s\S]*WebGL/.test(await page.locator('.graphics-note').innerText()), true);
  await page.click('.graphics-note summary');
  eq('…with what the browser reported, for diagnosing', /webgl\s*unavailable/i.test(await page.locator('.graphics-note dl').innerText()), true);
  eq('the plan is drawn in its place, with the cabinets to pick', `${await page.locator('.design-2d-dwg svg').count()}|${await page.locator('.design-2d-pick .chip').count()}`, `1|${p.cabinets.length}`);
  eq('the 3D-only buttons (cover, save view, render) aren’t offered', await page.locator('.render-view button:has-text("Photo render"), .render-view button:has-text("Use as cover")').count(), 0);
  await page.click('button[role=tab]:has-text("Back"), .seg button:has-text("Back")').catch(() => {});
  await page.waitForTimeout(400);
  eq('an elevation: the wall drawn, only its cabinets listed', await page.locator('.design-2d-pick .chip').count(), p.cabinets.filter((c) => c.wall === 'back').length);
  // Pick one and change it from the panel, as in 3D
  const firstId = await page.locator('.design-2d-pick .chip').first().evaluate((b) => b.textContent);
  await page.locator('.design-2d-pick .chip').first().click();
  await page.waitForSelector('#cab-w');
  const before = await page.evaluate((name) => (JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!).cabinets as { name: string; width: number }[]).find((c) => name!.startsWith(c.name))!.width, firstId);
  const width = page.locator('#cab-w');
  await width.fill(String(before + 3)); await width.press('Enter'); await page.waitForTimeout(800);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!).cabinets.map((c: { width: number }) => c.width));
  eq('a cabinet picked from the list is edited from its panel (width)', after.includes(before + 3), true);
  // A group: Shift-click adds
  await page.locator('.design-2d-pick .chip').nth(1).click({ modifiers: ['Shift'] });
  await page.waitForTimeout(300);
  eq('Shift-click makes a group (the group panel opens)', await page.locator('.design-2d-pick .chip.on').count() >= 2, true);
  // Every tab
  for (const t of TABS) {
    await page.locator(`nav button:text-is("${t}"), [role=tablist] button:text-is("${t}"), button:text-is("${t}")`).first().click().catch(() => {});
    await page.waitForTimeout(700);
  }
  eq(`every tab opens with no script error (${TABS.length} tabs)`, errors.join(' / '), '');
  // Furniture without 3D
  await page.locator('button:text-is("Furniture builder")').first().click();
  await page.waitForTimeout(600);
  await page.locator('button:has-text("Dining table")').first().click().catch(() => {});
  await page.waitForTimeout(600);
  await page.locator('button:has-text("Rectangle"), button:has-text("Start"), button:has-text("Design it")').first().click().catch(() => {});
  await page.waitForTimeout(800);
  const furn = await page.locator('.part-3d').count() ? `${await page.locator('.part-3d .design-2d-dwg svg').count()}|${(await page.locator('.part-3d .design-2d-pick .chip').count()) > 3}` : 'no piece open';
  eq('the furniture builder draws the piece in 2D and lists its parts to pick', furn, '1|true');
  if (furn === '1|true') { await page.locator('.part-3d .design-2d-pick .chip').first().click(); await page.waitForTimeout(400); eq('…a part picked from the list opens its editor', await page.locator('.part-3d .design-2d-pick .chip.on').count(), 1); }
  // Present mode
  await page.locator('button:text-is("Design")').first().click();
  await page.waitForTimeout(500);
  await page.locator('button:text-is("Present")').first().click();
  await page.waitForSelector('.present', { timeout: 10000 });
  eq('Present mode shows the design in 2D instead of 3D', await page.locator('.present .design-2d-dwg svg').count() >= 1, true);
  await page.keyboard.press('Escape');
  eq('still no script errors', errors.join(' / '), '');
  await browser.close();

  // 2. The review setting on a browser that has WebGL
  const b2 = await chromium.launch();
  const pg = await b2.newPage({ viewport: { width: 1200, height: 800 } });
  const e2: string[] = [];
  pg.on('pageerror', (e) => e2.push(e.message));
  await seed(pg);
  await pg.goto(`${url}?graphics=2d`);
  await pg.waitForSelector('.graphics-note', { timeout: 20000 });
  eq('?graphics=2d turns 3D off on purpose, said so, with a way back', `${/as set for review or testing/.test(await pg.locator('.graphics-note').innerText())}|${await pg.locator('.graphics-note button:has-text("Try 3D")').count()}|${await pg.locator('canvas').count()}`, 'true|1|0');
  await pg.click('.graphics-note button:has-text("Try 3D")');
  await pg.waitForSelector('canvas', { timeout: 20000 });
  eq('…and “Try 3D” brings the 3D view back', await pg.locator('.graphics-note').count(), 0);
  eq('no script errors with the setting', e2.join(' / '), '');
  await b2.close();
  console.log(failed ? `${failed} of ${failed + passed} no-WebGL checks FAILED` : `All ${passed} no-WebGL checks passed`);
  if (failed) process.exit(1);
})();
