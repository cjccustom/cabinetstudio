// W9 stages 1–3 in the built app (npm run build:preview): the consultation exchange, with synthetic workspaces
// made by Codex's own workspace.mjs (node scripts/exchange/make-workspace.mjs <dir>).
// Off by default (nothing shown, nothing loaded); on, the folder opens read-only in the browser, rooms bind by
// the registry's IDs, a return previews as "not approved", and a room's menu in the outline opens the review.
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { serveBuild, seedOnLoad } from './persist';
import { sampleProject } from '../src/model/defaults';
import { addRoom, roomTabs, switchRoom } from '../src/model/rooms';
import { normalize } from '../src/store';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const fx = resolve('node_modules/.cache/exchange-fixture');
execFileSync('node', ['scripts/exchange/make-workspace.mjs', fx], { stdio: 'ignore' });
const expected = JSON.parse(readFileSync(join(fx, 'expected.json'), 'utf8'));

(async () => {
  const pw = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const shell = existsSync('/opt/pw-browsers') ? readdirSync('/opt/pw-browsers').find((d) => /^chromium_headless_shell-\d/.test(d)) : undefined;
  const exe = process.env.PW_CHROMIUM ?? (shell ? readdirSync(`/opt/pw-browsers/${shell}`).map((d) => `/opt/pw-browsers/${shell}/${d}/headless_shell`).find((f) => existsSync(f)) : undefined);
  const b = await pw.chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async (seed?: (p: import('playwright').Page) => Promise<void>) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    const url = await serveBuild(ctx);
    const p = await ctx.newPage(); const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message));
    const scripts: string[] = []; p.on('request', (r) => scripts.push(r.url()));
    if (seed) await seed(p);
    await p.goto(url); await p.waitForTimeout(2500);
    return { p, errs, ctx };
  };

  // 1. Off (the default): no section in Clients, the setting is offered, nothing about the exchange runs
  {
    const { p, errs, ctx } = await open();
    await p.click('.rail [data-ws=clients]'); await p.waitForTimeout(600);
    ok(await p.locator('#consultation').count() === 0, 'off by default: no consultation section in Clients');
    await p.click('.rail [data-ws=settings]'); await p.waitForTimeout(400);
    ok(await p.locator('label:has-text("Consultation exchange (preview)") input[type=checkbox]:not(:checked)').count() === 1, 'Settings offers the feature, unchecked');
    await p.click('.rail [data-ws=project]'); await p.waitForTimeout(500);
    await p.keyboard.press('Control+k'); await p.waitForTimeout(200); await p.keyboard.type('Consultation'); await p.waitForTimeout(200);
    ok(!(await p.locator('body').innerText()).includes('Consultation review'), 'off: no consultation command in ⌘K');
    await p.keyboard.press('Escape');
    ok(errs.length === 0, 'no page errors (off): ' + errs.join('; '));
    await ctx.close();
  }

  // 2. On, with a saved job whose project ID is the exchange's (three rooms)
  let job = normalize({ ...sampleProject(), projectId: expected.projectID });
  job = addRoom(job, 'Pantry'); job = addRoom(job, 'Mudroom'); job = switchRoom(job, roomTabs(job)[0].id);
  const [, pantryId] = roomTabs(job).map((t) => t.id);
  const { p, errs, ctx } = await open(async (pg) => {
    await seedOnLoad(pg, 'cabinet-studio.project.v1', JSON.stringify(job));
    await seedOnLoad(pg, 'cabinet-studio.features.v1', { exchange: true });
  });
  await p.click('.rail [data-ws=clients]'); await p.waitForTimeout(600);
  const sec = p.locator('#consultation');
  ok(await sec.count() === 1, 'on: consultation section in Clients');
  await sec.locator('summary').click();
  // The picker is a folder picker; Playwright uploads a directory to a webkitdirectory input
  await sec.locator('input[type=file]').first().setInputFiles(join(fx, 'Alder Kitchen exchange'));
  await p.waitForTimeout(1500);
  const text = await sec.innerText();
  ok(!/can’t be used/.test(text), 'the synthetic workspace opens without problems');
  ok(await sec.locator('.consult-rooms tbody tr').count() === 3, 'one row per room in the job');
  ok(await sec.locator('.consult-issued tbody tr').count() === expected.issued.length, `issued revisions listed (${expected.issued.length})`);
  ok(await sec.locator('.consult-issued .tag:has-text("current")').count() === 1, 'one issued revision marked current');
  ok(/Approved into the archive\s+1 return/.test(text), 'approved returns counted apart from issued');
  ok(/Previewed here\s+nothing/.test(text), 'nothing previewed yet');
  ok(await sec.locator('.consult-visit').count() >= 1 && /tape, verified|laser, verified|estimated/.test(text), 'approved visit shows measurements with provenance');

  // Bind Pantry: the same-name location is offered, not bound, until Bind is pressed
  const before = await p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').exchange);
  ok(before === undefined, 'nothing bound by opening the folder (names only suggest)');
  const row = sec.locator('.consult-rooms tbody tr:has(td:first-child:text-is("Pantry"))');
  ok((await row.locator('select option:checked').innerText()).includes('(same name)'), 'Pantry offered its same-name location');
  await row.locator('button:has-text("Bind")').click(); await p.waitForTimeout(1200);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').exchange);
  const want = expected.catalog?.locations?.find((r: { roomName: string }) => r.roomName === 'Pantry')?.location ?? expected.locations?.find((r: { roomName: string }) => r.roomName === 'Pantry')?.location;
  const got = saved?.rooms?.[pantryId];
  ok(!!got && !!want && got.propertyID === want.propertyID && got.floorID === want.floorID && got.roomID === want.roomID, 'Bind stores the registry tuple verbatim in the job');
  ok(await row.locator('button:has-text("Unbind")').count() === 1, 'bound row offers Unbind');

  // Preview a pending return: shown, not approved; a foreign one is refused with the exchange's reason
  const pick = sec.locator('input[type=file][accept=".csx"]');
  await pick.setInputFiles(join(fx, 'returns', 'visit-2.csx')); await p.waitForTimeout(1200);
  ok(/not approved yet/.test(await sec.locator('.consult-preview').innerText()), 'visit-2 previews as not approved');
  ok(/Previewed here\s+not approved/.test(await sec.innerText()), 'states show the preview separately');
  ok(await sec.locator('button:has-text("Approve")').count() === 0, 'no approve control in the browser');
  await pick.setInputFiles(join(fx, 'returns', 'foreign.csx')); await p.waitForTimeout(1000);
  ok(/Not accepted:/.test(await sec.innerText()), 'a return for another project is refused');

  // The room's menu in the Design outline opens the review for that room
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(800);
  const pantryRow = p.locator('.outline [role=treeitem]', { hasText: 'Pantry' }).first();
  if (await pantryRow.count()) {
    await pantryRow.click({ button: 'right' }); await p.waitForTimeout(200);
    const item = p.locator('.ctx-menu [role=menuitem]:has-text("Consultation review")');
    ok(await item.count() === 1, 'room menu offers Consultation review');
    await item.click(); await p.waitForTimeout(800);
    ok((await p.evaluate(() => localStorage.getItem('cabinet-studio.mode')))?.includes('clients'), 'it opens Clients');
    ok(await p.locator('#consultation[open]').count() === 1, 'with the review open');
    ok(await p.locator('.consult-rooms tr.focus:has(td:first-child:text-is("Pantry"))').count() === 1, 'and Pantry picked out');
  } else ok(false, 'Pantry row in the outline');

  // Nothing written outside the job: the fixture folder is unchanged on disk (checked by check:exchange too)
  ok(errs.length === 0, 'no page errors (on): ' + errs.join('; '));
  await ctx.close(); await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
