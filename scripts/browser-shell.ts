// CS-654 shell workflow checks: real clicks and keys against the built preview (npm run build:preview).
// Rail and stage navigation, remembered stages, File menu, dialogs and Escape, ⌘K, typing in fields,
// and no sideways page scroll at 1024/1280/1440. Pass a folder to also save the File menu screenshot.
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { committed, serveBuild } from './persist';
const out = process.argv[2];
let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const pw = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const shell = existsSync('/opt/pw-browsers') ? readdirSync('/opt/pw-browsers').find((d) => /^chromium_headless_shell-\d/.test(d)) : undefined;
  const exe = process.env.PW_CHROMIUM ?? (shell ? readdirSync(`/opt/pw-browsers/${shell}`).map((d) => `/opt/pw-browsers/${shell}/${d}/headless_shell`).find((f) => existsSync(f)) : undefined);
  const b = await pw.chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // W8 (CS-658): served over http, as the app runs for real; on file:// a reload could beat the storage commit
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const appUrl = await serveBuild(ctx);
  const p = await ctx.newPage(); const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message));
  // Clear storage once, on the first load only (window.name survives a reload)
  await p.addInitScript(() => { if (window.name !== 'seeded') { window.name = 'seeded'; localStorage.clear(); } });
  await p.goto(appUrl); await p.waitForTimeout(3000);
  const mode = () => p.evaluate(() => localStorage.getItem('cabinet-studio.mode'));
  const shot = async (n: string) => out && p.screenshot({ path: `${out}/${n}.png` });

  // Rail -> workspace entry stage; stage tabs switch; last stage remembered
  await p.click('.rail [data-ws=project]'); await p.waitForTimeout(500);
  ok((await mode())?.includes('design'), 'project rail opens Design');
  await p.click('[role=tab][data-mode=quote]'); await p.waitForTimeout(500);
  ok((await mode())?.includes('quote'), 'Estimate tab');
  ok(await p.locator('[role=tab][data-mode=quote][aria-selected=true]').count() === 1, 'Estimate tab selected');
  await p.click('.rail [data-ws=shop]'); await p.waitForTimeout(500);
  ok((await mode())?.includes('cutlist'), 'shop rail opens Cut lists');
  await p.click('.rail [data-ws=project]'); await p.waitForTimeout(500);
  ok((await mode())?.includes('quote'), 'project rail returns to last stage (Estimate)');
  await p.click('.rail [data-ws=business]'); await p.waitForTimeout(500);
  ok(await p.locator('.rail [data-ws=business][aria-current]').count() === 1, 'rail aria-current');
  await p.click('.rail [data-ws=settings]'); await p.waitForTimeout(500);
  ok(await p.locator('.settings-stage').count() === 1, 'Settings page');

  // File menu: keyboard open, arrow navigation, Escape closes without side effects
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(800);
  await p.click('.file-menu .menu-btn'); await p.waitForTimeout(200);
  const items = await p.locator('.menu-pop [role=menuitem]').allTextContents();
  ok(items.some((t: string) => /Project file/.test(t)) && items.some((t: string) => /New job/.test(t)) && items.some((t: string) => /Present/.test(t)) && items.some((t: string) => /Save/.test(t)), 'File menu items: ' + items.join('|'));
  await shot('1280-File-menu');
  await p.keyboard.press('ArrowDown');
  ok(await p.evaluate(() => document.activeElement?.getAttribute('role') === 'menuitem'), 'arrow moves focus into menu');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await p.locator('.menu-pop').count() === 0, 'Escape closes menu');
  ok((await mode())?.includes('design'), 'Escape did not change mode');
  await p.click('.file-menu .menu-btn'); await p.mouse.click(640, 500); await p.waitForTimeout(200);
  ok(await p.locator('.menu-pop').count() === 0, 'outside click closes menu');

  // Project file dialog via File menu
  await p.click('.file-menu .menu-btn'); await p.click('.menu-pop [role=menuitem]:has-text("Project file")'); await p.waitForTimeout(400);
  ok(await p.locator('[role=dialog], dialog[open], .modal').count() > 0, 'Project file dialog opens from File menu');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok(await p.locator('[aria-modal=true]').count() === 0, 'Escape closes Project file dialog');
  await p.click('.file-menu .menu-btn'); await p.click('.menu-pop [role=menuitem]:has-text("New job")'); await p.waitForTimeout(300);
  const before = await p.evaluate(() => document.querySelectorAll('[aria-modal=true]').length);
  await p.keyboard.press('Delete'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
  ok(before === 1 && await p.locator('#new-title').count() === 1, 'shortcuts blocked while New job dialog open');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok(await p.locator('#new-title').count() === 0, 'Escape closes New job dialog');
  await p.keyboard.press('Control+k'); await p.waitForTimeout(300); await p.keyboard.press('Control+k'); await p.waitForTimeout(300);
  ok(await p.locator('.cmd').count() === 0, '⌘K toggles search shut');

  // Command palette: go to Estimate by old name "quote"
  await p.keyboard.press('Control+k'); await p.waitForTimeout(300);
  await p.waitForFunction(() => document.activeElement?.classList.contains('cmd-q'));
  await p.keyboard.type('go to estimate'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  ok((await mode())?.includes('quote'), '⌘K Go to Estimate');
  await p.keyboard.press('Control+k'); await p.waitForTimeout(300);
  await p.keyboard.type('quote'); await p.waitForTimeout(200);
  const hits = await p.locator('[role=option], .cmd-list li, .commands li').allTextContents();
  ok(hits.some((t: string) => /Estimate/.test(t)), '⌘K "quote" finds Estimate: ' + hits.slice(0, 4).join('|'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // Typing in a field does not trigger shortcuts (z / Delete inside the client search)
  await p.click('.rail [data-ws=clients]'); await p.waitForTimeout(500);
  const f = p.locator('input[placeholder="Find a client"]');
  await f.click(); await p.keyboard.type('zz'); await p.keyboard.press('Backspace');
  ok((await f.inputValue()) === 'z', 'typing and Backspace stay in the field');
  ok((await mode())?.includes('clients'), 'no navigation while typing');

  // ── W2: the design tool row, the view's corner and the status bar ─────────────
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(800);
  const proj = async () => { await p.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 5000 }).catch(() => undefined); return p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}')); };
  const count = async () => ((await proj()).cabinets ?? []).length;
  ok(await p.locator('.stage .view-tools, .stage .add-toolbar, .stage .issue-bar, .stage .render-view').count() === 0, 'nothing of the old overlays is left over the view');
  ok(await p.locator('.stage .view-corner button').count() === 4, 'the corner holds zoom out, zoom in, frame and reset');
  // Views by key and by menu
  await p.locator('.st-view').click(); // focus off any field
  await p.keyboard.press('2'); await p.waitForTimeout(300);
  ok(await p.locator('.views button[aria-pressed=true]', { hasText: 'Plan' }).count() === 1, 'key 2 shows the plan');
  await p.keyboard.press('4'); await p.waitForTimeout(300);
  ok(/Left elevation/.test(await p.locator('.view-elev .menu-btn').innerText()), 'key 4 shows the left elevation');
  await p.click('.view-elev .menu-btn'); await p.getByRole('menuitemcheckbox', { name: /Back/ }).click(); await p.waitForTimeout(300);
  ok(/Back elevation/.test(await p.locator('.view-elev .menu-btn').innerText()), 'Elevation ▾ › Back');
  await p.keyboard.press('1'); await p.waitForTimeout(400);
  // Show ▾ toggles what's drawn and stays truthful
  await p.click('.show-menu .menu-btn');
  const walls0 = await p.getByRole('menuitemcheckbox', { name: 'Walls' }).getAttribute('aria-checked');
  await p.getByRole('menuitemcheckbox', { name: 'Walls' }).click(); await p.waitForTimeout(200);
  await p.click('.show-menu .menu-btn');
  ok(walls0 === 'true' && await p.getByRole('menuitemcheckbox', { name: 'Walls' }).getAttribute('aria-checked') === 'false', 'Show ▾ › Walls turns the walls off');
  await p.getByRole('menuitemcheckbox', { name: 'Walls' }).click(); await p.waitForTimeout(200);
  // Camera ▾
  await p.click('.camera-menu .menu-btn'); await p.getByRole('menuitemcheckbox', { name: /^Pan/ }).click(); await p.waitForTimeout(200);
  ok(/Pan/.test(await p.locator('.camera-menu .menu-btn').innerText()), 'Camera ▾ › Pan');
  await p.click('.camera-menu .menu-btn'); await p.getByRole('menuitemcheckbox', { name: /^Orbit/ }).click(); await p.waitForTimeout(200);
  // Add palette: A opens it on the last category, a search and Enter adds, Recent remembers, Escape doesn't deselect
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  const n0 = Number(/(\d+) cabinets/.exec(await p.locator('.st-sel').innerText())?.[1] ?? -1); // the saved copy may not exist yet on a fresh start
  await p.keyboard.press('a'); await p.waitForTimeout(300);
  ok(await p.locator('.pop-panel:not([hidden]) .add-q').evaluate((e) => e === document.activeElement), 'A opens the Add palette with the search box focused');
  await shot('1280-Add-palette');
  await p.keyboard.type('sink'); await p.waitForTimeout(150); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  await p.waitForFunction((n) => (JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').cabinets ?? []).length === n, n0 + 1, { timeout: 5000 }).catch(() => undefined);
  ok(await count() === n0 + 1, `search "sink" + Enter adds a cabinet (${n0} → ${await count()})`);
  ok(await p.locator('.pop-panel:not([hidden]) .add-pal').count() === 0, 'the palette closes after adding');
  await p.keyboard.press('a'); await p.waitForTimeout(300);
  ok(/Sink/.test(await p.locator('.add-list').innerText()), 'Recent lists what was just added');
  await p.locator('.add-cats button', { hasText: 'Room items' }).click(); await p.waitForTimeout(150);
  ok(await p.locator('.add-list .add-row').count() >= 10, 'Room items lists the room items');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await p.locator('.pop-panel:not([hidden])').count() === 0 && !!(await proj()).cabinets && (await p.locator('.st-sel').innerText()).length > 0, 'Escape closes the palette');
  await p.keyboard.press('a'); await p.waitForTimeout(200);
  ok(/Room items/.test(await p.locator('.add-cats button.on').innerText()), 'the palette reopens on the last category');
  await p.keyboard.press('Escape');
  // Issues: the list selects and frames
  if (await p.locator('.issues-menu .menu-btn').count()) {
    await p.click('.issues-menu .menu-btn'); await p.waitForTimeout(200);
    await p.locator('.issue-list button:not([disabled])').first().click(); await p.waitForTimeout(600);
    ok(/·/.test(await p.locator('.st-sel').innerText()) && !/Nothing picked/.test(await p.locator('.st-sel').innerText()), 'an issue picks its cabinet: ' + await p.locator('.st-sel').innerText());
  } else ok(true, 'no issues to list');
  // Frame and reset keep the project unchanged (camera only)
  const projBefore = JSON.stringify(await proj());
  await p.locator('.st-view').click();
  await p.keyboard.press('z'); await p.keyboard.press('Shift+Z'); await p.click('.view-corner [aria-label="Frame selection"]'); await p.click('.view-corner [aria-label="Zoom in"]');
  await p.waitForTimeout(300);
  ok(JSON.stringify(await proj()) === projBefore, 'frame, zoom and reset change nothing in the project');
  // Price: same figure as Estimate's Quote card; the toggle hides it; never in Present
  await p.waitForTimeout(600);
  const chip = (await p.locator('.price-chip b').innerText()).trim();
  await p.click('.price-chip'); await p.waitForTimeout(800);
  const card = (await p.locator('.qs-card.total .qs-num').first().innerText()).trim();
  ok(chip === card && /\$/.test(chip), `the status bar's estimate matches Estimate (${chip} / ${card})`);
  await p.click('.rail [data-ws=settings]'); await p.waitForTimeout(300);
  await p.getByLabel(/estimate total in Design/).uncheck();
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(500);
  ok(await p.locator('.price-chip').count() === 0, 'the Settings toggle hides the estimate');
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.workspace.v1') ?? '{}').showPrice);
  ok(kept === false, 'the choice is kept on this device');
  await p.click('.rail [data-ws=settings]'); await p.getByLabel(/estimate total in Design/).check();
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(500);
  await p.click('.file-menu .menu-btn'); await p.getByRole('menuitem', { name: /^Present/ }).click(); await p.waitForTimeout(1200);
  const presText = await p.locator('body').innerText();
  ok(await p.locator('.price-chip, .statusbar, .rail').count() === 0 && !/Estimate \$/.test(presText), 'Present shows no status bar, estimate chip or rail');
  await shot('1280-Present');
  await p.getByRole('button', { name: 'Exit' }).click(); await p.waitForTimeout(600);
  // Capture popover: its buttons, and a dialog it opens survives the popover closing
  await p.click('.capture-menu .menu-btn'); await p.waitForTimeout(200);
  const caps = await p.locator('.capture-list button').allInnerTexts();
  ok(['Use as cover', 'Add to drawings', 'Photo render', 'Save this view'].every((c) => caps.includes(c)), 'Capture ▾ holds cover, drawings, photo render, save view: ' + caps.join('|'));
  await p.locator('.capture-list button', { hasText: 'Photo render' }).click(); await p.waitForTimeout(500);
  ok(await p.locator('[aria-modal=true]').count() === 1, 'Photo render opens its dialog');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok(await p.locator('[aria-modal=true]').count() === 0, 'Escape closes it');
  await p.keyboard.press('Escape');
  await shot('1280-Design-W2');

  // ── W3: panels that resize, fold and remember; focus mode ───────────────────
  const prefsNow = () => p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.workspace.v1') ?? '{}'));
  const widths = () => p.evaluate(() => {
    const w = (q: string) => { const e = document.querySelector(q); if (!e) return 0; const r = e.getBoundingClientRect(); return getComputedStyle(e).display === 'none' ? 0 : Math.round(r.width); };
    const st = document.querySelector('.stage')!.getBoundingClientRect();
    return { left: w('.sidebar'), right: w('aside.panel'), stage: Math.round(st.width), stageH: Math.round(st.height), sx: document.documentElement.scrollWidth - innerWidth };
  });
  await p.click('.rail [data-ws=settings]'); await p.getByRole('button', { name: 'Reset layout' }).click();
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(400);
  for (const [w, h, l, r] of [[1512, 982, 248, 316], [1440, 900, 248, 316], [1280, 800, 232, 300], [1180, 820, 0, 300], [1024, 768, 0, 300]] as const) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400);
    const x = await widths();
    ok(Math.abs(x.left - l) <= 1 && Math.abs(x.right - r) <= 1 && x.sx <= 0, `automatic panels at ${w}: left ${x.left} (want ${l}), right ${x.right} (want ${r}), view ${x.stage}×${x.stageH}`);
  }
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(400);
  { const x = await widths(); ok(x.stage >= 668 && x.stageH >= 690, `the view at 1280×800 is at least 668×690: ${x.stage}×${x.stageH}`); }
  // [ and ] fold the panels, and the choice is kept through a reload
  await p.locator('.st-view').click();
  await p.keyboard.press('['); await p.waitForTimeout(300);
  ok((await widths()).left === 0 && (await prefsNow()).leftOpen === false, '[ folds the left panel and keeps that');
  await p.keyboard.press(']'); await p.waitForTimeout(300);
  ok((await widths()).right === 0 && (await widths()).stage === 1280 - 48, '] folds the right panel: the view takes the width');
  // W8 (CS-658): reload only once the choice is committed to the browser's storage (read from a second page)
  const foldCommit = await committed(p.context(), 'cabinet-studio.workspace.v1', (v) => !!v && JSON.parse(v).leftOpen === false && JSON.parse(v).rightOpen === false, 5000);
  await p.reload(); await p.waitForTimeout(2500);
  ok(foldCommit.ok && (await widths()).left === 0 && (await widths()).right === 0, `folded panels stay folded after a reload (committed in ${foldCommit.ms} ms)`);
  await p.click('.panel-toggle.left'); await p.click('.panel-toggle.right'); await p.waitForTimeout(300);
  ok((await widths()).left === 232 && (await widths()).right === 300, 'the toolbar buttons open them again');
  // Drag a divider; the width is kept; double-click goes back to automatic
  const dl = await p.locator('.divider.left').boundingBox();
  await p.mouse.move(dl!.x + 3, dl!.y + 200); await p.mouse.down(); await p.mouse.move(dl!.x + 63, dl!.y + 200, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  ok(Math.abs((await widths()).left - 292) <= 2 && Math.abs(((await prefsNow()).leftWidth ?? 0) - 292) <= 2, `dragging the divider 60 px widens the left panel: ${(await widths()).left}`);
  const dr = await p.locator('.divider.right').boundingBox();
  await p.mouse.move(dr!.x + 3, dr!.y + 200); await p.mouse.down(); await p.mouse.move(dr!.x - 400, dr!.y + 200, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  { const x = await widths(); ok(x.right <= 440 && x.stage >= 420 && x.sx <= 0, `a panel can't be dragged past its limit or crush the view: right ${x.right}, view ${x.stage}`); }
  await p.reload(); await p.waitForTimeout(2500);
  ok(Math.abs((await widths()).left - 292) <= 2, 'a dragged width is kept after a reload');
  await p.locator('.divider.left').dblclick(); await p.locator('.divider.right').dblclick(); await p.waitForTimeout(300);
  ok((await widths()).left === 232 && (await widths()).right === 300 && (await prefsNow()).leftWidth === null, 'double-clicking a divider goes back to the automatic width');
  // A divider takes arrow keys without moving the picked cabinet
  await p.keyboard.press('Escape');
  await p.click('.issues-menu .menu-btn').catch(() => undefined); await p.locator('.issue-list button:not([disabled])').first().click().catch(() => undefined); await p.waitForTimeout(400);
  const designBefore = JSON.stringify((await proj()).cabinets);
  await p.locator('.divider.left').focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
  ok((await widths()).left === 248 && JSON.stringify((await proj()).cabinets) === designBefore, `arrow keys on a divider resize it (${(await widths()).left}) and leave the design alone`);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  // Focus mode: F hides both panels, the tools stay; Esc lets go of the selection first, then leaves
  await p.locator('.st-view').click();
  await p.keyboard.press('f'); await p.waitForTimeout(300);
  { const x = await widths(); ok(x.left === 0 && x.right === 0 && x.stage === 1280 - 48 && await p.locator('.toolbar').isVisible() && await p.locator('.statusbar').isVisible(), `F: focus mode gives the view ${x.stage}×${x.stageH} with the tools and status kept`); }
  await shot('1280-Focus');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  const stillFocus = (await widths()).left === 0;
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok(stillFocus && (await widths()).left === 232, 'Esc first lets go of the selection, a second Esc leaves focus mode');
  await p.keyboard.press('a'); await p.waitForTimeout(250); await p.keyboard.type('f['); await p.waitForTimeout(200);
  ok((await widths()).left === 232 && !(await prefsNow()).focus, 'F and [ typed in the Add search do nothing to the layout');
  await p.keyboard.press('Escape');
  // A small window keeps the view usable whatever widths were set
  await p.evaluate(() => { const k = 'cabinet-studio.workspace.v1'; const v = JSON.parse(localStorage.getItem(k) ?? '{}'); localStorage.setItem(k, JSON.stringify({ ...v, leftWidth: 360, rightWidth: 440, leftOpen: true, rightOpen: true })); });
  await p.setViewportSize({ width: 1024, height: 700 }); await p.reload(); await p.waitForTimeout(2500);
  { const x = await widths(); ok(x.stage >= 420 && x.sx <= 0, `at 1024 with the widest panels set, the view keeps ${x.stage} px and nothing scrolls sideways (left ${x.left}, right ${x.right})`); }
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.click('.rail [data-ws=settings]'); await p.getByRole('button', { name: 'Reset layout' }).click();
  ok(JSON.stringify(await prefsNow()).includes('"leftWidth":null') && (await prefsNow()).focus === false, 'Reset layout goes back to the automatic layout');
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(400);
  await shot('1280-Design-W3');
  await p.click('.issues-menu .menu-btn').catch(() => undefined); await p.waitForTimeout(300); await shot('1280-Issues'); await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(500); await shot('1440-Design-W3');
  await p.keyboard.press('f'); await p.waitForTimeout(400); await shot('1440-Focus'); await p.keyboard.press('f'); await p.waitForTimeout(300);
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(300);

  // ── W4: one docked inspector ─────────────────────────────────────────────
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(300);
  const heads = () => p.locator('aside.panel .isec-head').evaluateAll((l) => l.map((b) => `${b.textContent}${b.getAttribute('aria-expanded') === 'true' ? '+' : '-'}`));
  // Nothing picked: the room, the job, the room's elements; W5: then the room settings (from the old Room tab), folded
  const roomView = async () => { const h = await heads(); return h[0] === 'Whole job+' && h[1] === 'In this room+' && h.slice(2).every((x) => x.endsWith('-')) && h.includes('Room size-'); };
  await p.locator('.st-view').click(); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await roomView(), `nothing picked: the room's sections, then its settings folded (${(await heads()).join('|')})`);
  await shot('1440-Inspector-room');
  // A cabinet: Size & placement and its openings open, the rest folded, actions once
  await p.locator('.add-menu .menu-btn').click(); await p.locator('.add-cats button', { hasText: 'Base' }).first().click(); await p.locator('.add-list .add-row > button:first-child').first().click(); await p.waitForTimeout(500);
  const h0 = (await heads()).filter((h) => !h.startsWith('Issues'));
  ok(h0[0] === 'Size & placement+' && h0[1] === 'Openings+' && h0.slice(2).every((h) => h.endsWith('-')) && h0.some((h) => h.startsWith('How it’s built')) && h0.some((h) => h.startsWith('Cut parts')), `a base cabinet: ${h0.join('|')}`);
  ok(await p.locator('aside.panel .insp-actions').count() === 1 && await p.locator('aside.panel #cab-name').count() === 1 && await p.locator('.editor-win').count() === 0, 'one name box and one row of actions; no floating editor');
  // Keyboard: Tab reaches a heading, Enter folds it open; kept on this device through a reload
  await p.locator('aside.panel .isec-head', { hasText: 'How it’s built' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(250);
  ok((await heads()).includes('How it’s built+') && await p.locator('aside.panel .isec-head[aria-expanded="true"]', { hasText: 'How it’s built' }).evaluate((e) => e === document.activeElement), 'Enter on a focused heading opens it and keeps the focus there');
  await p.keyboard.press('Space'); await p.waitForTimeout(200);
  ok((await heads()).includes('How it’s built-'), 'Space folds it again');
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  await p.reload(); await p.waitForTimeout(2500);
  ok((await prefsNow()).sections['insp:build'] === true, 'the open section is kept in the workspace preferences');
  // Undo and redo work on inspector edits
  await p.locator('.add-menu .menu-btn').click(); await p.locator('.add-cats button', { hasText: 'Base' }).first().click(); await p.locator('.add-list .add-row > button:first-child').first().click(); await p.waitForTimeout(500);
  ok((await heads()).includes('How it’s built+'), 'after a reload the next cabinet opens with How it’s built still open');
  const w0 = await p.locator('aside.panel #cab-w').inputValue();
  await p.locator('aside.panel #cab-w').fill('27'); await p.keyboard.press('Enter'); await p.locator('.st-view').click(); await p.waitForTimeout(300);
  const lastW = async () => { await p.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 5000 }).catch(() => undefined); return p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').cabinets.at(-1).width); };
  const w1 = await lastW();
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  const w2 = await lastW();
  await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(300);
  ok(w1 === 27 && String(w2) !== '27' && (await lastW()) === 27, `undo and redo after an inspector edit: ${w0} → ${w1}, undo ${w2}, redo ${await lastW()}`);
  // The stepper moves through the job, keeping the same sections open
  const name0 = await p.locator('aside.panel #cab-name').inputValue();
  await p.getByRole('button', { name: 'Next cabinet' }).click(); await p.waitForTimeout(300);
  ok((await p.locator('aside.panel #cab-name').inputValue()) !== name0 && (await heads()).includes('How it’s built+'), 'Next cabinet steps through the job with the same sections open');
  // Open all / Close all
  await p.locator('aside.panel').getByRole('button', { name: 'Open all' }).click(); await p.waitForTimeout(400);
  ok((await heads()).every((h) => h.endsWith('+')), 'Open all opens every section');
  const dupIds = await p.evaluate(() => { const seen = new Map<string, number>(); for (const e of document.querySelectorAll('[id]')) seen.set(e.id, (seen.get(e.id) ?? 0) + 1); return [...seen].filter(([, n]) => n > 1).map(([id]) => id); });
  ok(dupIds.length === 0, `with every section open, no element id is used twice (CS-657)${dupIds.length ? `: ${dupIds.join(', ')}` : ''}`);
  await p.locator('aside.panel').getByRole('button', { name: 'Close all' }).click(); await p.waitForTimeout(300);
  ok((await heads()).every((h) => h.endsWith('-')), 'Close all folds every section');
  await p.locator('aside.panel .isec-head', { hasText: 'Size & placement' }).click(); await p.locator('aside.panel .isec-head', { hasText: 'Openings' }).click();
  // A room item from Add reveals its element: the coffered ceiling, then Esc back to the room
  await p.locator('.add-menu .menu-btn').click(); await p.locator('.add-cats button', { hasText: 'Room items' }).first().click(); await p.locator('.add-list .add-row > button:first-child', { hasText: 'Coffered ceiling' }).click(); await p.waitForTimeout(500);
  ok((await heads()).join('|').startsWith('Ceiling+') && await p.locator('aside.panel .insp-head', { hasText: 'Ceiling & coffers' }).count() === 1, `Add › Coffered ceiling shows the ceiling in the inspector: ${(await heads()).join('|')}`);
  await shot('1440-Inspector-ceiling');
  await p.locator('.st-view').click(); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  ok(await roomView(), 'Esc goes back to the room');
  await p.getByRole('button', { name: 'Rolling ladder', exact: true }).click(); await p.waitForTimeout(300);
  ok((await heads()).join('|') === 'Rolling ladder+', 'In this room › Rolling ladder opens it here');
  // Several picked: the group panel, its sections folding too
  await p.getByRole('button', { name: '‹ Room' }).click(); await p.waitForTimeout(200);
  await p.locator('.add-menu .menu-btn').click(); await p.locator('.add-cats button', { hasText: 'Base' }).first().click(); await p.locator('.add-list .add-row > button:first-child').first().click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: /^Pick everything on the .* wall/ }).first().click(); await p.waitForTimeout(400);
  const gh = await heads(); const gt = (await p.locator('aside.panel .insp-head strong').first().textContent()) ?? '';
  ok(/^\d+ cabinets picked$/.test(gt) && gh.length >= 2, `several picked: the group panel in folding sections (${gt}: ${gh.join('|')})`);
  await shot('1440-Inspector-group');
  // Focus mode hides the inspector; a reveal brings it back
  await p.locator('.st-view').click(); await p.keyboard.press('Escape'); await p.keyboard.press('f'); await p.waitForTimeout(300);
  await p.locator('.add-menu .menu-btn').click(); await p.locator('.add-cats button', { hasText: 'Room items' }).first().click(); await p.locator('.add-list .add-row > button:first-child', { hasText: 'Pilaster' }).click(); await p.waitForTimeout(500);
  ok((await widths()).right > 0 && !(await prefsNow()).focus && (await heads()).filter((h) => !h.startsWith('Issues'))[0] === 'Size & placement+', `in focus mode, adding a pilaster brings the inspector back at Size & placement: right ${(await widths()).right}, focus ${(await prefsNow()).focus}, ${(await heads()).join('|')}`);
  await shot('1440-Inspector-cabinet');
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(300);

  // ── W5: outline, library, context menu ───────────────────────────────────
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.evaluate(() => localStorage.removeItem('cabinet-studio.project.v1')); await p.reload(); await p.waitForTimeout(2500);
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(500);
  const saved = async () => { await p.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 5000 }).catch(() => undefined); return p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? 'null')); };
  const row = (label: string) => p.locator('[role=treeitem]').filter({ has: p.locator('.ol-label', { hasText: new RegExp(`^${label}$`) }) });
  if ((await p.locator('#left-outline').getAttribute('aria-selected')) !== 'true') await p.locator('#left-outline').click();
  ok(await p.locator('[role=tablist][aria-label="Left panel"] [role=tab]').allInnerTexts().then((t) => t.join('|') === 'Outline|Library|Shop standards'), 'the left panel: Outline | Library | Shop standards');
  const rowsNow = await p.locator('[role=treeitem]').count();
  ok(rowsNow >= 15 && await row('Back wall').count() === 1 && await row('Room components').count() === 1, `the outline lists the room, its walls, cabinets and components (${rowsNow} rows)`);
  // Outline → view and inspector
  await row('B2').click(); await p.waitForTimeout(300);
  ok((await p.locator('aside.panel #cab-name').inputValue()) === 'B2' && (await row('B2').getAttribute('aria-selected')) === 'true', 'clicking a cabinet row picks it: the inspector shows it and the row is marked');
  await shot('1440-Outline');
  // Inspector/view → outline: the stepper picks the next one; its row is marked and scrolled into view
  await p.getByRole('button', { name: 'Next cabinet' }).click(); await p.waitForTimeout(300);
  const nextName = await p.locator('aside.panel #cab-name').inputValue();
  const inView = await row(nextName).evaluate((e) => { const r = e.getBoundingClientRect(), t = e.closest('.side-body')!.getBoundingClientRect(); return r.top >= t.top - 1 && r.bottom <= t.bottom + 1; });
  ok(nextName !== 'B2' && (await row(nextName).getAttribute('aria-selected')) === 'true' && (await row('B2').getAttribute('aria-selected')) === 'false' && inView, `picking elsewhere marks the row (${nextName}) and keeps it in sight`);
  await shot('1440-Outline-picked');
  // Shift-click adds to the selection
  const other = ['B5', 'B4', 'B1'].find((x) => x !== nextName)!;
  await row(other).click({ modifiers: ['Shift'] }); await p.waitForTimeout(300);
  ok(await p.locator('[role=treeitem][aria-selected=true]').count() === 2, 'Shift-click on a row adds it to the picked group');
  await p.locator('.st-view').click(); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // Open and shut groups; kept through a reload
  await row('Back wall').click(); await p.waitForTimeout(200);
  ok(await row('B1').count() === 0 && (await row('Back wall').getAttribute('aria-expanded')) === 'false', 'clicking a wall row shuts it');
  await p.reload(); await p.waitForTimeout(2500);
  ok(await row('B1').count() === 0 && (await prefsNow()).outline['w:back'] === false, 'a shut wall stays shut through a reload (workspace preferences)');
  await row('Back wall').focus(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200);
  ok(await row('B1').count() === 1, 'ArrowRight opens it again');
  // Keyboard through the tree
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(100);
  const k1 = await p.evaluate(() => (document.activeElement as HTMLElement).dataset.key);
  await p.keyboard.press('End'); const kEnd = await p.evaluate(() => (document.activeElement as HTMLElement).dataset.key);
  await p.keyboard.press('Home'); const kHome = await p.evaluate(() => (document.activeElement as HTMLElement).dataset.key);
  const lastKey = await p.locator('[role=treeitem]').last().getAttribute('data-key');
  ok(!!k1?.startsWith('c:') && kEnd === lastKey && !!kHome?.startsWith('r:'), `arrows, End and Home move through the rows (${k1}, ${kEnd}, ${kHome})`);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok((await p.locator('aside.panel #cab-name').count()) === 1, 'Enter on a cabinet row picks it');
  // Search
  await p.locator('.ol-search').fill('b4'); await p.waitForTimeout(250);
  const found = await p.locator('[role=treeitem] .ol-label').allInnerTexts();
  ok(found.includes('B4') && !found.includes('B1') && found.includes('Back wall'), `search keeps the match and the rows above it: ${found.join('|')}`);
  await p.locator('.ol-search').press('Enter'); await p.waitForTimeout(250);
  ok((await p.locator('aside.panel #cab-name').inputValue()) === 'B4', 'Enter in the search picks the first match');
  await p.locator('.ol-search').press('Escape'); await p.waitForTimeout(200);
  ok((await p.locator('.ol-search').inputValue()) === '' && await row('B1').count() === 1 && await p.locator('aside.panel #cab-name').count() === 1, 'Esc clears the search and keeps the pick');
  // Issue badges add up to the status bar's count
  const badge = Number(await p.locator('.ol-row.k-room .ol-issues').first().textContent().catch(() => '0'));
  const bar = Number(((await p.locator('.issues-menu .menu-btn').textContent().catch(() => '')) ?? '').match(/\d+/)?.[0] ?? 0);
  ok(badge === bar, `the room row's issue badge matches the status bar (${badge} / ${bar})`);
  // Hide in the view, and show again
  await row('B2').hover(); await p.getByRole('button', { name: 'Hide B2 in the view' }).click(); await p.waitForTimeout(200);
  ok(await p.getByRole('button', { name: 'Show hidden (1)' }).count() === 1 && await p.locator('.ol-row.off').count() === 1, 'the eye hides a cabinet in the view; the row says so');
  await p.getByRole('button', { name: 'Show hidden (1)' }).click(); await p.waitForTimeout(200);
  ok(await p.locator('.ol-row.off').count() === 0, 'Show hidden brings it back');
  // Context menu on a row: the registry's actions, keys shown, keyboard, Esc
  const cabs0 = (await saved())?.cabinets.length ?? 11;
  await row('B2').click({ button: 'right' }); await p.waitForTimeout(250);
  const menuItems = await p.locator('.ctx-menu [role=menuitem] span').allInnerTexts();
  ok(['Show in the inspector', 'Duplicate', 'Hide in view', 'Save to My cabinets…', 'Delete', 'Frame selection'].every((x) => menuItems.includes(x)), `right-click: ${menuItems.join('|')}`);
  ok(await p.locator('.ctx-menu [role=menuitem]', { hasText: 'Duplicate' }).locator('kbd').count() === 1, 'menu menuItems show their keys');
  await shot('1440-Context-menu');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  ok(await p.evaluate(() => document.activeElement?.getAttribute('role')) === 'menuitem', 'arrow keys move through the menu');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  ok(await p.locator('.ctx-menu').count() === 0 && (await p.locator('aside.panel #cab-name').inputValue()) === 'B2', 'Esc closes the menu and keeps the pick');
  await row('B2').click({ button: 'right' }); await p.locator('.ctx-menu [role=menuitem]', { hasText: 'Duplicate' }).click(); await p.waitForTimeout(400);
  ok((await saved()).cabinets.length === cabs0 + 1, 'Duplicate from the menu adds one cabinet');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  ok((await saved()).cabinets.length === cabs0, 'undo takes it back');
  await row('B2').click({ button: 'right' }); await p.locator('.ctx-menu [role=menuitem]', { hasText: 'Hide in view' }).click(); await p.waitForTimeout(200);
  ok(await p.locator('.ol-row.off').count() === 1, 'Hide in view from the menu hides it');
  await p.getByRole('button', { name: /^Show hidden/ }).click();
  // Library: search, adds-to wall (kept), a saved custom cabinet
  await p.locator('#left-library').click(); await p.waitForTimeout(250);
  await p.locator('.library .ol-search').fill('sink'); await p.waitForTimeout(200);
  const libHits = await p.locator('.library .lib-item').allInnerTexts();
  ok(libHits.length >= 1 && libHits.every((t) => /sink/i.test(t)), `library search: ${libHits.map((t) => t.split('\n')[0]).join('|')}`);
  await p.locator('.library .ol-search').fill('');
  await p.selectOption('#lib-wall', 'left'); await p.locator('.library .lib-item', { hasText: 'Base, drawer over door' }).first().click(); await p.waitForTimeout(400);
  ok((await saved()).cabinets.at(-1).wall === 'left' && (await prefsNow()).libWall === 'left', 'Adds to › Left wall puts it there and is remembered');
  await p.selectOption('#lib-wall', 'auto');
  p.once('dialog', (d) => void d.accept('Fictional test base'));
  await p.getByRole('button', { name: /^Save .* to My cabinets…$/ }).click(); await p.waitForTimeout(400);
  ok(await p.locator('.library .lib-item', { hasText: 'Fictional test base' }).count() === 1, 'Save to My cabinets puts it in the Library');
  const nMine = (await saved()).cabinets.length;
  await p.locator('.library .lib-item', { hasText: 'Fictional test base' }).click(); await p.waitForTimeout(300);
  ok((await saved()).cabinets.length === nMine + 1, 'a saved cabinet adds like any other');
  await shot('1440-Library');
  await p.reload(); await p.waitForTimeout(2500);
  ok((await p.locator('#left-library').getAttribute('aria-selected')) === 'true', 'the chosen left tab is kept through a reload');
  await p.locator('#left-outline').click();
  // A large job: 300 cabinets. The outline draws, and picking a row deep in the list is quick
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!); const base = pr.cabinets[0]; pr.cabinets = Array.from({ length: 300 }, (_, i) => ({ ...base, id: `big_${i}`, name: `L${i}`, wall: ['back', 'left', 'right', 'front'][i % 4], offset: Math.floor(i / 4) * 20 })); localStorage.setItem('cabinet-studio.project.v1', JSON.stringify(pr)); });
  await p.reload(); await p.waitForTimeout(4000);
  const bigRows = await p.locator('[role=treeitem]').count();
  // Timed in the page (event to the inspector showing it; typing to the narrowed tree): Playwright's own actions wait
  // for frames, and software WebGL takes seconds per frame with 300 cabinets, which a GPU does not (see W8)
  const pickMs = await p.evaluate(async () => { const t = performance.now(); document.querySelector('[role=treeitem][data-key="c:big_297"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    while ((document.querySelector('aside.panel #cab-name') as HTMLInputElement | null)?.value !== 'L297') await new Promise((r) => setTimeout(r, 5)); return Math.round(performance.now() - t); });
  const findMs = await p.evaluate(async () => { const box = document.querySelector('.ol-search') as HTMLInputElement; const t = performance.now();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'l29'); box.dispatchEvent(new Event('input', { bubbles: true }));
    while (document.querySelectorAll('[role=treeitem]').length >= 30) await new Promise((r) => setTimeout(r, 5)); return Math.round(performance.now() - t); });
  ok(bigRows >= 300 && pickMs < 1500 && findMs < 500, `300 cabinets: ${bigRows} rows; picking a deep row shows it in the inspector in ${pickMs} ms, search narrows in ${findMs} ms`);
  console.log(`  W5 timing: ${bigRows} rows, pick ${pickMs} ms, search ${findMs} ms`);
  await p.locator('.ol-search').fill('');
  await p.evaluate(() => localStorage.removeItem('cabinet-studio.project.v1')); await p.reload(); await p.waitForTimeout(2500);
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(300);

  // ── W6: the other workspaces ─────────────────────────────────────────────
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(500);
  await p.locator('.st-view').click(); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await p.locator('aside.panel [role=tab]').count() === 0, 'Design’s right panel is the inspector only (Cut list and Orders moved to Shop)');
  await p.getByRole('button', { name: 'Orders for this job…' }).click(); await p.waitForTimeout(600);
  ok((await mode())?.includes('orders') && await p.locator('[role=tab][data-mode=orders][aria-selected=true]').count() === 1, 'Whole job › Orders for this job opens Shop › Orders');
  ok(await p.locator('.orders-stage h2', { hasText: 'Orders for' }).count() === 1 && await p.getByRole('button', { name: 'Drawer box calculator…' }).count() === 1, 'Shop › Orders has the release, order lists and the drawer box calculator');
  await p.getByRole('button', { name: 'Drawer box calculator…' }).click(); await p.waitForTimeout(300);
  ok(await p.locator('[aria-modal=true]').count() === 1, 'the drawer box calculator opens from Orders'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await shot('1280-Shop-Orders');
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Cut list for this job…' }).click(); await p.waitForTimeout(600);
  ok((await mode())?.includes('cutlist'), 'Whole job › Cut list for this job opens Shop › Cut lists');
  // Drawings: one toolbar row, Add dimension whole
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=drawings]'); await p.waitForTimeout(1500);
  const dwBar = await p.locator('.dw-bar').evaluate((e) => { const b = e.getBoundingClientRect(); const btn = e.querySelector('button')!.getBoundingClientRect(); const btnEl = e.querySelector('button')!; const z = e.querySelector('.dw-zoom') as HTMLElement; return { h: Math.round(b.height), cut: btnEl.scrollWidth > btnEl.clientWidth + 1 || btn.right > b.right || z.scrollWidth > z.clientWidth + 1 }; });
  ok(dwBar.h <= 44 && !dwBar.cut, `Drawings toolbar is one row; Add dimension and the zoom figure are whole (${dwBar.h} px)`);
  await shot('1280-Drawings');
  // Business: a side list with the page marked
  await p.click('.rail [data-ws=business]'); await p.click('[role=tab][data-mode=biz]'); await p.waitForTimeout(600);
  await p.locator('.side-nav button', { hasText: 'Bank rules' }).click(); await p.waitForTimeout(400);
  ok(await p.locator('.side-nav button[aria-current=page]').innerText() === 'Bank rules' && await p.locator('.side-nav button').evaluateAll((l) => l.every((b) => getComputedStyle(b).textAlign === 'left')), 'Business pages are a left-aligned list with the page on screen marked');
  await p.locator('.side-nav button', { hasText: 'Financial baseline' }).click(); await p.waitForTimeout(300);
  await shot('1280-Business');
  // Furniture: captions stay inside their cards
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=furniture]'); await p.waitForTimeout(800);
  const spill = await p.locator('.fb-card').evaluateAll((l) => l.filter((c) => [...c.querySelectorAll('b, .hint')].some((t) => { const a = t.getBoundingClientRect(), b = c.getBoundingClientRect(); return a.left < b.left - 1 || a.right > b.right + 1; })).length);
  ok(spill === 0 && await p.locator('.fb-card').count() > 5, `Furniture cards: no caption past its card (${spill})`);
  await shot('1280-Furniture');
  // Clients: the right column says where a job goes
  await p.click('.rail [data-ws=clients]'); await p.waitForTimeout(800);
  ok(await p.locator('aside.panel .stage-steps li').count() >= 3, 'Clients: with no client open, the right column lists the job’s stages');
  await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(400);

  // ── W7: one name, one key, one tooltip; nothing of the shop side while presenting ─────────
  {
    const ctrlish = await p.evaluate(() => !/mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent));
    const undoKey = ctrlish ? 'Ctrl+Z' : '⌘Z';
    ok((await p.locator('.actions button', { hasText: /^Undo$/ }).getAttribute('title')) === `Undo (${undoKey})`, `header Undo's tooltip spells the key for this device (${undoKey})`);
    const leftTip = (await p.locator('.panel-toggle.left').getAttribute('title')) ?? '', rightTip = (await p.locator('.panel-toggle.right').getAttribute('title')) ?? '';
    ok(/outline, library and shop standards \(\[\)/.test(leftTip) && /inspector \(\]\)/.test(rightTip) && !/cut list|orders/i.test(rightTip), `panel toggles name what the panels hold now (${rightTip})`);
    await p.locator('.st-view').click(); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    await p.keyboard.press('?'); await p.waitForTimeout(300);
    const sheet = p.locator('[role=dialog][aria-labelledby=keys-title]');
    const sheetText = await sheet.innerText().catch(() => '');
    ok(await sheet.count() === 1 && sheetText.includes(undoKey) && /Frame selection/.test(sheetText) && /Focus mode/.test(sheetText) && /Move what is picked/.test(sheetText), '? opens the shortcut sheet: registry keys and the other keys, spelled for this device');
    await shot('1280-Shortcuts');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok(await sheet.count() === 0, 'Escape closes the shortcut sheet');
    await p.keyboard.press(ctrlish ? 'Control+k' : 'Meta+k'); await p.locator('.cmd-q').fill('frame'); await p.waitForTimeout(200);
    ok(await p.locator('.cmd-list li', { hasText: 'Frame selection' }).locator('kbd').innerText().catch(() => '') === 'Z', '⌘K shows each action’s key beside it');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    await p.locator('.file-menu button').first().click(); await p.waitForTimeout(200);
    ok(await p.getByRole('menuitem', { name: /Keyboard shortcuts/ }).count() === 1, 'File menu lists Keyboard shortcuts (with its key)');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    // Presenting: Delete, Undo, ⌘K and ? do nothing behind the customer's view
    // Start from the sample kitchen (earlier checks may leave a blank job), so there is something to protect
    await p.locator('.file-menu button').first().click(); await p.getByRole('menuitem', { name: /New job/ }).click();
    await p.getByRole('button', { name: 'Sample kitchen' }).click(); await p.waitForTimeout(800);
    await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(400);
    await p.locator('#left-outline').click().catch(() => undefined); await p.waitForTimeout(200);
    const cabCount = () => p.evaluate(() => { try { return (JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').cabinets ?? []).length as number; } catch { return -1; } });
    await p.locator('[role=treeitem][data-key^="c:"]').first().click(); await p.waitForTimeout(200);
    const before = await cabCount();
    await p.locator('.file-menu button').first().click(); await p.getByRole('menuitem', { name: /Present to the client/ }).click(); await p.waitForTimeout(800);
    for (const k of ['Delete', 'Backspace', ctrlish ? 'Control+z' : 'Meta+z', ctrlish ? 'Control+k' : 'Meta+k', '?', 'a', 'h']) { await p.keyboard.press(k); await p.waitForTimeout(80); }
    ok(await p.locator('[aria-modal=true], .cmd, .pop-panel:not([hidden])').count() === 0, 'while presenting, no shop dialog, search or palette opens from a key');
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    const after = await cabCount();
    ok(before > 0 && after === before && await p.locator('.topbar').count() === 1, `while presenting, Delete and Undo left the design alone (${before} → ${after} cabinets)`);
  }

  // No horizontal page overflow at 1280 / 1440 / 1024 in Design
  for (const [w, h] of [[1024, 768], [1280, 800], [1440, 900]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.click('.rail [data-ws=project]'); await p.click('[role=tab][data-mode=design]'); await p.waitForTimeout(500);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(sx <= 0, `no horizontal scroll at ${w}: ${sx}`);
  }
  ok(errs.length === 0, 'page errors: ' + errs.join(' | '));
  console.log(`${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
