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
import { bindRoom } from '../src/model/exchange';
import type { Registry } from '../src/model/exchange';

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
  await ctx.close();

  // 3. Stages 4–5 in Design: a job whose room is bound to the scanned kitchen; the folder opened from the room's
  // inspector; the reference scan over plan and 3D, labelled; the site measurements with their provenance;
  // nothing in present mode; the saved job unchanged.
  {
    const S = expected.scanned;
    const reg = { ...S.catalog, projectID: expected.projectID } as Registry;
    let kjob = normalize({ ...sampleProject(), projectId: expected.projectID });
    const bound = bindRoom(kjob, roomTabs(kjob)[0].id, reg, reg.locations.find((r) => r.roomName === 'Design room')!);
    if ('error' in bound) throw new Error(bound.error);
    kjob = bound.project;
    const { p, errs, ctx } = await open(async (pg) => {
      await seedOnLoad(pg, 'cabinet-studio.project.v1', JSON.stringify(kjob));
      await seedOnLoad(pg, 'cabinet-studio.features.v1', { exchange: true });
    });
    const saved = async () => JSON.parse((await p.evaluate(() => localStorage.getItem('cabinet-studio.project.v1'))) ?? '{}');
    const keep = (j: any) => JSON.stringify({ room: j.room, cabinets: j.cabinets, openings: j.openings, exchange: j.exchange, projectId: j.projectId, rooms: j.rooms });
    await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(800);
    const before = keep(await saved());
    const sec = p.locator('[data-sec="room:site"]');
    ok(await sec.count() === 1, 'Design: the room inspector has a “Site scan & measurements” section (feature on)');
    if (await sec.locator('.isec-body').count() === 0) await sec.locator('.isec-head').click();
    ok(/Bound to .*Design room/.test(await sec.innerText()) && /Open the exchange folder/.test(await sec.innerText()), 'it names the bound location and offers to open the folder');
    await sec.locator('input[type=file]').setInputFiles(S.root); await p.waitForTimeout(2500);
    const panel = sec.locator('[data-testid=site-ref]');
    ok(await panel.count() === 1, 'the folder opens from Design (no trip to Clients)');
    const opts = await panel.locator('select[aria-label="Scan revision"] option').allInnerTexts();
    ok(opts.length === 2 && /revision 1 of 2/.test(opts[0]) && /revision 2 of 2 \(latest\)/.test(opts[1]), 'both scan revisions listed, numbered, the latest marked: ' + opts.join(' | '));
    ok((await panel.locator('select[aria-label="Scan revision"]').inputValue()) === 'scan-kitchen-r2', 'the latest revision is picked by default');
    const ptext = await panel.innerText();
    ok(/estimates/.test(ptext) && /Fitted by the desktop/.test(ptext), 'the scan is called an estimate and the alignment is stated');
    ok(/Width\s+[\d.]+″\s+≈157\.48″/.test(ptext) && /Depth\s+[\d.]+″\s+≈118\.11″/.test(ptext) && /Height\s+[\d.]+″\s+≈98\.43″/.test(ptext), 'estimated sizes beside the design’s');
    ok(await panel.locator('[data-testid=ref-unresolved] li').count() >= 2, 'unresolved geometry listed');
    // Site measurements: verified readings with who/how/when, the manual one marked, and disagreements flagged
    const mt = panel.locator('table[aria-label="Site measurements"]');
    const mtext = await mt.innerText();
    ok(await mt.locator('tbody tr').count() >= 4, 'site measurements table lists the readings');
    ok(/Verified by Field tech A/.test(mtext) && /Manual, not verified/.test(mtext) && /tape/.test(mtext) && /laser/.test(mtext) && /4002 mm/.test(mtext), 'each reading shows instrument, standing and observer');
    ok((mtext.match(/Verified readings disagree/g) ?? []).length === 1 && await mt.locator('tr.flag:has-text("4002 mm")').count() === 1, 'the width’s tape (157.5″) and laser (4002 mm) readings are flagged as disagreeing, nothing else is');
    ok(/nothing changes until you apply/.test(ptext) && await panel.locator('button:has-text("Apply"), button:has-text("Create the room")').count() === 0, 'looking changes nothing: applying is a separate, explicit step');
    await panel.locator('[data-testid=start-update]').click(); await p.waitForTimeout(500);
    ok(/Reference only, not applied/.test(await panel.locator('[data-testid=scan-apply]').innerText()) && await panel.locator('button:has-text("Apply to this room")').count() === 0, 'a capture Codex can’t place as a rectangle (an unplaceable opening) stays reference-only: nothing to apply');
    await panel.locator('[data-testid=scan-apply] button:has-text("Close")').click();
    // Overlay: off until asked; on, in plan (labels) and 3D (pixels change), with the badge
    ok(await p.locator('[data-testid=ref-badge]').count() === 0, 'no overlay or badge until asked');
    await p.click('.views button:has-text("3D")'); await p.waitForTimeout(600);
    const shot = async () => (await p.locator('.stage canvas').first().screenshot()).toString('base64');
    const off3d = await shot();
    await panel.locator('label:has-text("Show it over the plan and 3D views") input').check(); await p.waitForTimeout(900);
    const badge = p.locator('[data-testid=ref-badge]');
    ok(await badge.count() === 1 && /scan-kitchen · revision 2 of 2/.test(await badge.innerText()) && /fitted/.test(await badge.innerText()) && /estimated · read-only/.test(await badge.innerText()), '3D: badge names scan, revision, alignment, “estimated · read-only”');
    ok((await shot()) !== off3d, '3D: the reference lines are drawn');
    await p.click('.views button:has-text("Plan")'); await p.waitForTimeout(900);
    ok(await p.locator('.ref-label').count() >= 1 && /≈157\.5″ scan · estimated/.test(await p.locator('.ref-label').first().innerText()), 'plan: estimated size labels on the overlay');
    ok(await badge.count() === 1, 'plan: badge shown');
    await panel.locator('button:has-text("Turn 90°")').click(); await p.waitForTimeout(700);
    ok(/turned 90°/.test(await badge.innerText()), 'turning the alignment shows in the badge');
    await panel.locator('select[aria-label="Scan revision"]').selectOption('scan-kitchen-r1'); await p.waitForTimeout(700);
    ok(/revision 1 of 2 \(superseded\)/.test(await badge.innerText()) && /later revision/.test(await panel.innerText()), 'an earlier revision is shown as superseded');
    await panel.locator('input[name=ref-align]').nth(1).check(); await p.waitForTimeout(700);
    ok(/as captured/.test(await badge.innerText()) && /not aligned to the design/.test(await panel.innerText()), 'capture coordinates are labelled as not aligned, with no size estimate');
    // Present mode: nothing of the scan
    await p.click('.file-menu .menu-btn'); await p.getByRole('menuitem', { name: /^Present/ }).click(); await p.waitForTimeout(1200);
    ok(await p.locator('[data-testid=ref-badge], .ref-label').count() === 0 && !/scan-kitchen|Reference scan/.test(await p.locator('body').innerText()), 'present mode: no overlay, labels or badge');
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    ok(keep(await saved()) === before, 'the saved job is unchanged: no scan data, design geometry kept');
    ok(errs.length === 0, 'no page errors (Design reference): ' + errs.join('; '));
    await ctx.close();
  }
  // 4. Stage 6: scan-to-design in Design. The kitchen updated from its clean capture with explicit decisions;
  // undo and redo exact; a stale preview and another window's save refuse; a new room from the mudroom scan.
  {
    const A = expected.applying;
    const reg = { ...A.catalog, projectID: expected.projectID } as Registry;
    let job = normalize({ ...sampleProject(), projectId: expected.projectID });
    job = { ...job, room: { width: 150, depth: 120, height: 96 }, openings: [], cabinets: job.cabinets.filter((c) => c.wall === 'back' && !c.island && !(c.wallInset ?? 0) && c.offset + c.width <= 140).slice(0, 3) };
    const bound = bindRoom(job, roomTabs(job)[0].id, reg, reg.locations.find((r) => r.roomName === 'Design room')!);
    if ('error' in bound) throw new Error(bound.error);
    job = bound.project;
    const { p, errs, ctx } = await open(async (pg) => {
      await seedOnLoad(pg, 'cabinet-studio.project.v1', JSON.stringify(job));
      await seedOnLoad(pg, 'cabinet-studio.features.v1', { exchange: true });
    });
    p.on('dialog', (d) => void d.accept());
    // CS-660: saves are decided in an IndexedDB transaction; read storage once the save status says it's done
    const stored = async () => { await p.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 5000 }).catch(() => undefined); return (await p.evaluate(() => localStorage.getItem('cabinet-studio.project.v1'))) ?? ''; };
    const parsed = async () => JSON.parse(await stored());
    await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(800);
    const sec = p.locator('[data-sec="room:site"]');
    if (await sec.locator('.isec-body').count() === 0) await sec.locator('.isec-head').click();
    await sec.locator('input[type=file]').setInputFiles(A.root); await p.waitForTimeout(2500);
    const cabsBefore = JSON.stringify((await parsed()).cabinets);
    const savedBefore = await stored();
    await sec.locator('[data-testid=start-update]').click(); await p.waitForTimeout(600);
    const panel = sec.locator('[data-testid=scan-apply]');
    const apply = panel.locator('button:has-text("Apply to this room")');
    ok(await panel.count() === 1 && await apply.isDisabled(), 'update: the preview opens with Apply disabled');
    ok(/Explain each measurement disagreement/.test(await panel.locator('[data-testid=apply-error]').innerText()), 'update: disagreeing readings must be explained (Codex’s message shown)');
    const opts = await panel.locator('select[aria-label="Width: what to take"] option').allInnerTexts();
    ok(opts.length === 3 && /Keep the design’s 150\.00″/.test(opts[0]) && opts.some((o) => /tape, verified by Field tech B/.test(o)) && opts.some((o) => /4002 mm/.test(o)), 'update: width offers keep-design or each verified reading, no estimate: ' + opts.join(' | '));
    const hopts = panel.locator('select[aria-label="Height: what to take"] option');
    ok(await hopts.count() === 2 && await hopts.nth(1).isDisabled() && /manual, not verified/.test(await hopts.nth(1).innerText()), 'update: a manual reading is listed but can’t be chosen');
    const pickReading = async (subject: string, re: RegExp) => { const sel = panel.locator(`select[aria-label="${subject}: what to take"]`); const v = await sel.locator('option').evaluateAll((os, src) => (os as HTMLOptionElement[]).find((o) => new RegExp(src).test(o.textContent ?? ''))?.value, re.source); await sel.selectOption(v!); };
    await pickReading('Width', /tape/); await panel.locator('input[aria-label="Width: reason"]').fill('Tape at counter height; the laser hit the casing');
    await pickReading('Depth', /laser/); await panel.locator('input[aria-label="Depth: reason"]').fill('Verified laser reading');
    await p.waitForTimeout(300);
    const ba = await panel.locator('table[aria-label="Before and after"]').innerText();
    ok(/Width\s+150\.00″\s+157\.50″/.test(ba) && /Depth\s+120\.00″\s+118\.00″/.test(ba) && /Height\s+96\.00″\s+96\.00″/.test(ba) && /Back wall\s+150\.00″\s+157\.50″/.test(ba) && /Left wall\s+120\.00″\s+118\.00″/.test(ba), 'update: before and after for dimensions and walls');
    ok(/shown for reference; not added/.test(await panel.innerText()), 'update: the scan’s openings are listed as reference only');
    ok(await apply.isEnabled(), 'update: Apply is enabled once every decision is explicit');
    await apply.click(); await p.waitForTimeout(600);
    // CS-660: the save is decided in an IndexedDB transaction, after the re-render: wait for it to reach storage
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').room?.width === 157.5, undefined, { timeout: 5000 }).catch(() => undefined);
    const after = await parsed();
    ok(/Applied to the room/.test(await panel.innerText()) && after.room.width === 157.5 && after.room.depth === 118 && after.room.height === 96, 'update: applied: 157.5 × 118 × 96');
    ok(JSON.stringify(after.cabinets) === cabsBefore, 'update: cabinet placements kept exactly');
    const rec = after.exchange.applications?.[0];
    ok(after.exchange.applications?.length === 1 && rec.estimates.every((e: { standing: string }) => e.standing === 'estimated') && rec.observations.length === 4 && rec.decisions.filter((d: { reason: string | null }) => d.reason).length === 2 && JSON.stringify(after.release ?? null) === JSON.stringify(JSON.parse(savedBefore).release ?? null), 'update: provenance kept with the job; manufacturing release untouched');
    const savedAfter = await stored();
    await p.locator('.actions button', { hasText: /^Undo$/ }).click(); await p.waitForTimeout(500);
    ok((await stored()) === savedBefore, 'undo: one step restores the saved job byte for byte');
    await p.locator('.actions button', { hasText: /^Redo$/ }).click(); await p.waitForTimeout(500);
    ok((await stored()) === savedAfter, 'redo: restores the applied job byte for byte');
    await p.locator('.actions button', { hasText: /^Undo$/ }).click(); await p.waitForTimeout(500);
    // A stale preview: made, then the room changes (here by Redo) before Apply
    await panel.locator('button:has-text("Done")').click().catch(() => undefined);
    await sec.locator('[data-testid=start-update]').click(); await p.waitForTimeout(500);
    await pickReading('Width', /tape/); await panel.locator('input[aria-label="Width: reason"]').fill('Tape');
    await pickReading('Depth', /laser/); await panel.locator('input[aria-label="Depth: reason"]').fill('Laser');
    await p.locator('.actions button', { hasText: /^Redo$/ }).click(); await p.waitForTimeout(500);
    ok(/changed since the preview/.test(await panel.locator('[data-testid=apply-stale]').innerText()) && await apply.isDisabled(), 'stale preview: the room changed after the preview, so Apply is refused until it is made again');
    await p.locator('.actions button', { hasText: /^Undo$/ }).click(); await p.waitForTimeout(500);
    ok((await stored()) === savedBefore && (await panel.locator('[data-testid=apply-stale]').count()) === 0 && await apply.isEnabled(), '…and back at the previewed revision it can go ahead again (exact digest match)');
    // Another window saves: this one may not apply until the person chooses a version
    const other = await ctx.newPage(); await other.goto(p.url()); await other.waitForTimeout(2000);
    await other.evaluate(() => { const k = 'cabinet-studio.project.v1'; const j = JSON.parse(localStorage.getItem(k)!); j.name = 'Renamed in another window'; localStorage.setItem(k, JSON.stringify(j)); });
    await p.waitForTimeout(500);
    ok(/Another window saved/.test(await panel.locator('[data-testid=apply-stale]').innerText()) && await apply.isDisabled(), 'another window’s save: applying is refused here until a version is chosen');
    await other.close();
    await p.locator('.save-status button', { hasText: 'Keep this window’s' }).click(); await p.locator('.save-status button', { hasText: 'Save over it' }).click(); await p.waitForTimeout(300);
    await panel.locator('button:has-text("Cancel")').click();
    // A new room from the mudroom's scan
    const nr = sec.locator('[data-testid=new-rooms]');
    ok(await nr.count() === 1 && /Mudroom/.test(await nr.innerText()), 'new room: the scanned mudroom, not in the job, is offered');
    const tabsBefore = (await parsed()).rooms?.length ?? 0;
    const savedNr = await stored();
    await nr.locator('button:has-text("Create a room from its scan")').click(); await p.waitForTimeout(600);
    const np = nr.locator('[data-testid=scan-apply]');
    const npt = await np.innerText(); if (!/Door 1 \(scanned\): created on the/.test(npt)) console.log('NEWROOM:', npt.slice(0, 1500));
    ok(/Door 1 \(scanned\): created on the (back|front|left|right) wall/.test(npt) && /estimated/.test(await np.innerText()), 'new room: preview shows its estimated size and the door it will get');
    await np.locator('button:has-text("Create the room")').click(); await p.waitForTimeout(800);
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').roomName === 'Mudroom', undefined, { timeout: 5000 }).catch(() => undefined);
    const made = await parsed();
    const mid = made.roomId;
    ok(made.roomName === 'Mudroom' && (made.rooms?.length ?? 0) === tabsBefore + 1 && made.openings.length === 1 && made.exchange.rooms[mid]?.roomName === 'Mudroom' && made.exchange.applications.at(-1).kind === 'new-room', 'new room: created on screen, with its door, bound to the mudroom location, recorded');
    ok(Math.abs(made.room.width - 2.4 / 0.0254) < 1e-9 && made.exchange.applications.at(-1).openings[0].standing === 'estimated', 'new room: its size and door are the scan’s estimates, marked estimated');
    ok(made.openings[0].provenance?.fields?.width === 'estimated' && made.openings[0].provenance?.fields?.trim === 'assumed', 'new room: its door records which properties are scan estimates and which were assumed (CS-660)');
    await p.locator('[data-sec="room:elements"] button', { hasText: 'Door 1 (scanned)' }).click(); await p.waitForTimeout(400);
    const note = p.locator('[data-sec="room:opening"] [data-testid=opening-provenance]');
    const noteText = (await note.count()) ? (await note.first().textContent()) ?? '' : '';
    ok(/scan estimate/.test(noteText) && /assumed/.test(noteText) && /Not a field measurement/.test(noteText), `the room’s openings list says the door’s size is a scan estimate and its casing assumed (${noteText.slice(0, 80) || 'not shown'})`);
    await p.locator('.actions button', { hasText: /^Undo$/ }).click(); await p.waitForTimeout(500);
    await p.waitForFunction((want) => localStorage.getItem('cabinet-studio.project.v1') === want, savedNr, { timeout: 5000 }).catch(() => undefined);
    ok((await stored()) === savedNr, 'new room: one Undo removes it and its binding, byte for byte');
    ok(errs.length === 0, 'no page errors (scan-to-design): ' + errs.join('; '));
    await ctx.close();
  }
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
