// The design tools in a real browser, on the sample kitchen: command search (⌘K), starring a command,
// picking a wall's cabinets and changing one property for all of them as one undo, arranging them,
// and a design alternative. No connectors, no client.
//
//   npm run build:preview && npm run check:browser-design
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { seedOnLoad } from './persist';
import { fileMenu, goTo } from './nav';

let failed = 0, passed = 0;
const check = (what: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); };

async function main() {
  const file = pathToFileURL(resolve('dist-preview/index.html'));
  if (!existsSync(file)) { console.log('Build first: npm run build:preview'); process.exit(1); }
  const require = createRequire(resolve('package.json'));
  const pw = require('playwright') as typeof import('playwright');
  const shell = existsSync('/opt/pw-browsers') ? readdirSync('/opt/pw-browsers').find((d) => /^chromium_headless_shell-\d/.test(d)) : undefined;
  let exe: string | undefined;
  try { exe = process.env.PW_CHROMIUM ?? (shell ? readdirSync(`/opt/pw-browsers/${shell}`).map((d) => `/opt/pw-browsers/${shell}/${d}/headless_shell`).find((f) => existsSync(f)) : undefined); } catch { exe = undefined; }
  const browser = await pw.chromium.launch(exe ? { executablePath: exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => void d.accept('Option B'));
  // A clean start on the first load only (a reload later in the test keeps what it set up)
  await page.addInitScript(() => { try { if (!sessionStorage.getItem('started')) { sessionStorage.setItem('started', '1'); localStorage.clear(); localStorage.setItem('cabinet-studio.mode', 'design'); } } catch { /* fine */ } });
  await page.goto(file.href);
  await page.waitForTimeout(2000);
  const project = async () => { await page.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 5000 }).catch(() => undefined); return page.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? 'null')); };
  const cmd = async (text: string) => {
    await page.keyboard.press('Control+k');
    await page.locator('.cmd-q').fill(text);
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
  };

  // Command search goes to a view and a tab
  await cmd('show plan');
  check('⌘K: "show plan" shows the plan', (await page.locator('.toolbar .views > button', { hasText: 'Plan' }).getAttribute('aria-pressed')) === 'true');
  await cmd('go quote');
  check('⌘K: "go quote" opens the Estimate (was Quote)', (await page.getByRole('tab', { name: 'Estimate', exact: true }).getAttribute('aria-selected')) === 'true');
  // A starred command comes first
  await page.keyboard.press('Control+k');
  await page.locator('.cmd-q').fill('present');
  await page.getByRole('button', { name: /^Star Present/ }).click();
  await page.locator('.cmd-q').fill('');
  await page.waitForTimeout(150);
  check('⌘K: a starred command is first', (await page.locator('.cmd-list li').first().innerText()).includes('Present to the client'));
  await page.keyboard.press('Escape');

  // Pick the back wall, set hinges on all of them, one undo puts them back
  await cmd('pick back wall');
  const picked = await page.locator('.insp-head strong').innerText().catch(() => '');
  check('⌘K: picking the back wall opens the group panel', /cabinets picked/.test(picked), picked);
  // The working copy on this device is written on the first change; the edit is that change
  await page.locator('details.overrides').first().evaluate((d) => { (d as HTMLDetailsElement).open = true; });
  await page.locator('select#ov-ov-hingeType').first().selectOption('compact');
  await page.waitForTimeout(500);
  const after = await project();
  const ids: string[] = after.cabinets.filter((c: { wall: string }) => c.wall === 'back').map((c: { id: string }) => c.id);
  check('group edit: hinges set on every picked cabinet', ids.length > 1 && ids.every((id) => after.cabinets.find((c: { id: string }) => c.id === id).overrides?.hingeType === 'compact'));
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.waitForTimeout(400);
  const before = await project();
  check('group edit: one Undo puts every cabinet back', ids.every((id) => before.cabinets.find((c: { id: string }) => c.id === id).overrides?.hingeType === undefined));
  check('group edit: nothing else on them was changed', ids.every((id) => { const a = after.cabinets.find((c: { id: string }) => c.id === id), b = before.cabinets.find((c: { id: string }) => c.id === id); const o = { ...a.overrides }; delete o.hingeType; return JSON.stringify({ ...a, overrides: Object.keys(o).length ? o : undefined }) === JSON.stringify(b); }));
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await page.waitForTimeout(400);
  check('group edit: Redo applies it to all again', (await project()).cabinets.filter((c: { id: string }) => ids.includes(c.id)).every((c: { overrides?: { hingeType?: string } }) => c.overrides?.hingeType === 'compact'));
  // Arrange: tops lined up; the message says what happened
  await page.getByRole('button', { name: 'Tops', exact: true }).click();
  await page.waitForTimeout(400);
  const msg = await page.locator('section.isec:has(> h3:has-text("Arrange")) p.ok, section.isec:has(> h3:has-text("Arrange")) p.warn').first().innerText().catch(() => '');
  check('arrange: lining up tops reports what it did', /Tops lined up|Nothing changed/.test(msg), msg);

  // A design alternative: made, picked, and switching back restores the first
  await page.getByRole('button', { name: '+ Alternative' }).click();
  await page.waitForTimeout(500);
  const alts = await page.locator('.alts select option').allInnerTexts();
  check('alternative: a second one, on screen', alts.length === 2 && alts.includes('Option B'), alts.join(', '));
  // Drawings: the installation set and the checks
  await goTo(page, 'drawings', 0);
  await page.waitForTimeout(1200);
  await page.getByRole('radio', { name: 'Installation' }).click();
  await page.waitForTimeout(1500);
  const qa = await page.locator('section.sec:has(> header > h3:has-text("Check the drawings"))').innerText().catch(() => '');
  check('drawings: the checks are listed for the set on screen', /to fix before printing/.test(qa), qa.slice(0, 80));
  check('drawings: the installation set is drawn', await page.locator('#sheet-I1').count() === 1 && /from the left corner/.test(await page.locator('#sheet-I2').innerText().catch(() => '')));
  // Measured on screen: a cover note too long for its space is caught as cut off
  await page.getByRole('radio', { name: 'For the customer' }).click();
  await page.waitForTimeout(1500);
  const clean = await page.locator('section.sec:has(> header > h3:has-text("Check the drawings")) .qa-list').innerText().catch(() => '');
  check('measured QA: the sample’s customer set has nothing cut off', !/cut off on paper \(measured\)/.test(clean), clean.slice(0, 120));
  // W8 (CS-658): put in place before the app starts on the next load, so the app reads it instead of racing
  // its own autosave (writing into the running page could be overwritten, or not yet committed at the reload)
  const savedNow = await page.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!));
  await seedOnLoad(page, 'cabinet-studio.project.v1', { ...savedNow, drawings: { ...(savedNow.drawings ?? {}), notes: Array.from({ length: 120 }, (_, i) => `Note line ${i + 1}: verify this on site before fabrication.`).join('\n') } });
  await page.reload();
  await page.waitForTimeout(1500);
  await goTo(page, 'drawings', 0);
  await page.getByRole('radio', { name: 'For the customer' }).click();
  // The measurement runs after the sheets are laid out: give it time on a slow machine
  let long = '';
  for (let i = 0; i < 40 && !/cut off on paper \(measured\)/.test(long); i++) { await page.waitForTimeout(500); long = await page.locator('section.sec:has(> header > h3:has-text("Check the drawings"))').innerText().catch(() => ''); }
  check('measured QA: a cover note too long for its space is caught as cut off', /cut off on paper \(measured\)/.test(long), long.slice(0, 160));
  check('no crashes', errors.length === 0, errors.slice(0, 2).join(' | '));
  await browser.close();
  console.log(failed ? `${failed} of ${failed + passed} browser design checks FAILED` : `All ${passed} browser design checks passed`);
  if (failed) process.exit(1);
}
void main().catch((e) => { console.error(e); process.exit(1); });
