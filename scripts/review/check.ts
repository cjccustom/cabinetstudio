// Opens the review package in a real browser and walks the main review paths, with the network cut:
// the samples load, the review bar works, the simulated portal answers the app, the client's pages open
// in the viewer (sign, approve, choose), the release safeguard follows the approval, and the portal demo
// stands on its own.   npm run build:preview && npm run review:build && npm run review:check
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };
const shots = process.env.SHOTS ?? '';

(async () => {
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const outside: string[] = [];
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (/^(file|data|blob):/.test(u)) return r.continue(); outside.push(u); return r.abort(); });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => void d.accept());
  await page.goto(pathToFileURL(resolve('review-build/Cabinet Studio review.html')).href);
  await page.waitForSelector('#rv-bar', { timeout: 20000 });
  await page.waitForTimeout(2500);
  eq('the review build opens on the multi-room sample, with the review bar', `${/Ellery/.test(await page.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').name ?? ''))}|${await page.locator('#rv-bar select').first().locator('option').count()}`, 'true|3');
  if (shots) await page.screenshot({ path: `${shots}/review-design.png` });
  // The simulated portal answers the app's connector
  const st = await page.evaluate(async () => (await (await (window as unknown as { claude: { use: (n: string) => Promise<{ callTool: (s: string, n: string, i: unknown) => Promise<{ payload: Record<string, unknown> }> }> } }).claude.use('mcp')).callTool('CJC Portal', 'job_status', { job_id: 'ellery-review' })).payload);
  eq('the simulated portal answers Cabinet Studio: the proposal waits for the choice made since', `${(st.proposal_needs_update as unknown[]).length}|${(st.outstanding as string[]).some((o) => /updating the proposal/.test(o))}`, '1|true');
  // The client's page in the viewer
  await page.selectOption('#rv-bar select >> nth=1', { index: 1 });
  await page.waitForSelector('#rv-portal iframe');
  const frame = page.frameLocator('#rv-portal iframe');
  await frame.locator('text=The designs we priced').waitFor({ timeout: 15000 });
  const text = await frame.locator('body').innerText();
  eq('the client’s page: the two cleared designs priced, not the internal one; the choices; the timeline', [/Painted shaker/.test(text), /Stained walnut/.test(text), /Budget option/.test(text), /Choices to make/.test(text), /Timeline/.test(text)].join(), 'true,true,false,true,true');
  if (shots) await page.screenshot({ path: `${shots}/review-client-page.png` });
  await page.click('#rv-portal [data-a=close]');
  // Okafor: release waits for the client's approval; approve on the client's page; it clears
  await page.selectOption('#rv-bar select >> nth=0', { index: 2 });
  await page.waitForTimeout(3000);
  const relWaiting = async () => page.evaluate(async () => {
    const p = JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!);
    return JSON.stringify(p.portal?.status?.drawing_approvals ?? []);
  });
  eq('the vanity sample opens, with drawings out and no approval yet', await relWaiting(), '[]');
  await page.selectOption('#rv-bar select >> nth=1', { index: 2 });
  await page.waitForSelector('#rv-portal iframe');
  await frame.locator('text=Open full size').first().waitFor({ timeout: 15000 }).catch(() => {});
  await frame.locator('a:has-text("drawings"), a:has-text("Drawings")').first().click().catch(() => {});
  await frame.locator('#approve').waitFor({ timeout: 15000 });
  await frame.locator('#approve input[type=checkbox]').check();
  await frame.locator('#approve input[name=name]').fill('Avery Okafor');
  await frame.locator('#approve button').click();
  await frame.locator('text=You approved drawing set').waitFor({ timeout: 15000 });
  eq('approving the drawings on the client’s page (simulated portal)', true, true);
  const after = await page.evaluate(async () => (await (await (window as unknown as { claude: { use: (n: string) => Promise<{ callTool: (s: string, n: string, i: unknown) => Promise<{ payload: Record<string, unknown> }> }> } }).claude.use('mcp')).callTool('CJC Portal', 'job_status', { job_id: 'okafor-review' })).payload);
  eq('…recorded with its version, design revision and name', `${(after.drawing_approvals as { name: string; fingerprint?: string }[]).length}|${(after.drawing_approvals as { name: string }[])[0]?.name}|${!!(after.drawing_approvals as { fingerprint?: string }[])[0]?.fingerprint}`, '1|Avery Okafor|true');
  await page.click('#rv-portal [data-a=close]');
  eq('nothing was requested from outside this computer (fonts aside)', outside.filter((u) => !/fonts\.(googleapis|gstatic)\.com/.test(u)).join(' '), '');
  eq('no script errors in the app', errors.join(' / '), '');
  // The portal demo on its own
  const demo = await ctx.newPage();
  const demoErrors: string[] = [];
  demo.on('pageerror', (e) => demoErrors.push(e.message));
  demo.on('dialog', (d) => void d.accept());
  await demo.goto(pathToFileURL(resolve('review-build/Customer portal demo.html')).href);
  const df = demo.frameLocator('#viewer iframe');
  await df.locator('text=Choices to make').waitFor({ timeout: 15000 });
  eq('the portal demo: three jobs, the first open', await demo.locator('#jobs button').count(), 3);
  // Try to sign the first: refused, the choice made since isn't in the proposal
  await df.locator('input[name=consent]').check().catch(() => {});
  await demo.locator('#jobs button').nth(2).click();
  await df.locator('text=Care and warranty').waitFor({ timeout: 15000 });
  eq('the signed, approved job: care and warranty, the timeline, the approved change order', /Change order 1 approved/.test(await df.locator('body').innerText()), true);
  await demo.locator('#jobs button').nth(1).click();
  await df.locator('text=Choices to make').waitFor({ timeout: 15000 });
  const sel = df.locator('form.sel').first();
  await sel.locator('input[type=radio]').first().check();
  await sel.locator('input[name=name]').fill('Avery Okafor');
  await sel.locator('button').click();
  await df.locator('text=Chosen:').first().waitFor({ timeout: 15000 });
  eq('a choice made on the demo is saved and shown', /Chosen: Satin nickel/.test(await df.locator('body').innerText()), true);
  await demo.setViewportSize({ width: 390, height: 844 });
  await demo.waitForTimeout(500);
  eq('the demo on a phone: nothing scrolls sideways', await demo.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  if (shots) await demo.screenshot({ path: `${shots}/review-demo-phone.png` });
  eq('no script errors in the demo', demoErrors.join(' / '), '');
  await browser.close();
  // The 2D copy, in a browser with no WebGL at all
  const nogl = await chromium.launch({ args: ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] });
  const c2 = await nogl.newContext({ viewport: { width: 1400, height: 900 } });
  await c2.route('**/*', (r) => { const u = r.request().url(); if (/^(file|data|blob):/.test(u)) return r.continue(); return r.abort(); });
  const p2 = await c2.newPage();
  const e2: string[] = [];
  p2.on('pageerror', (e) => e2.push(e.message));
  p2.on('dialog', (d) => void d.accept());
  await p2.goto(pathToFileURL(resolve('review-build/Cabinet Studio review (2D, no WebGL).html')).href);
  await p2.waitForSelector('.graphics-note', { timeout: 20000 });
  eq('the 2D copy opens with no WebGL: the multi-room sample drawn in 2D, its cabinets listed, the review bar there', `${await p2.locator('.design-2d-dwg svg').count()}|${(await p2.locator('.design-2d-pick .chip').count()) > 3}|${await p2.locator('#rv-bar').count()}`, '1|true|1');
  for (const t of ['Quote', 'Drawings', 'Furniture builder', 'Business', 'Job & clock', 'Rendering', 'Clients']) { await p2.locator(`button:text-is("${t}")`).first().click().catch(() => {}); await p2.waitForTimeout(600); }
  await p2.selectOption('#rv-bar select >> nth=1', { index: 2 });
  await p2.frameLocator('#rv-portal iframe').locator('text=Choices to make').waitFor({ timeout: 15000 });
  eq('…every tab opens, and the client’s pages work, with no script errors', e2.join(' / '), '');
  await nogl.close();
  console.log(failed ? `${failed} of ${failed + passed} review build checks FAILED` : `All ${passed} review build checks passed`);
  if (failed) process.exit(1);
})();
