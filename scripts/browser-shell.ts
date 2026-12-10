// CS-654 shell workflow checks: real clicks and keys against the built preview (npm run build:preview).
// Rail and stage navigation, remembered stages, File menu, dialogs and Escape, ⌘K, typing in fields,
// and no sideways page scroll at 1024/1280/1440. Pass a folder to also save the File menu screenshot.
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const out = process.argv[2];
let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const pw = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const shell = existsSync('/opt/pw-browsers') ? readdirSync('/opt/pw-browsers').find((d) => /^chromium_headless_shell-\d/.test(d)) : undefined;
  const exe = process.env.PW_CHROMIUM ?? (shell ? readdirSync(`/opt/pw-browsers/${shell}`).map((d) => `/opt/pw-browsers/${shell}/${d}/headless_shell`).find((f) => existsSync(f)) : undefined);
  const b = await pw.chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage(); const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message));
  // Clear storage once, on the first load only (window.name survives a reload; sessionStorage doesn't on file://)
  await p.addInitScript(() => { if (window.name !== 'seeded') { window.name = 'seeded'; localStorage.clear(); } });
  await p.goto(pathToFileURL(resolve('dist-preview/index.html')).href); await p.waitForTimeout(3000);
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
  const proj = () => p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}'));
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
  await p.reload(); await p.waitForTimeout(2500);
  ok((await widths()).left === 0 && (await widths()).right === 0, 'folded panels stay folded after a reload');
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
  // Nothing picked: the room, the job, the room's elements
  await p.locator('.st-view').click(); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok((await heads()).join('|') === 'Whole job+|In this room+', `nothing picked: the room's sections (${(await heads()).join('|')})`);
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
  const lastW = () => p.evaluate(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').cabinets.at(-1).width);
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
  await p.getByRole('button', { name: 'Open all' }).click(); await p.waitForTimeout(400);
  ok((await heads()).every((h) => h.endsWith('+')), 'Open all opens every section');
  const dupIds = await p.evaluate(() => { const seen = new Map<string, number>(); for (const e of document.querySelectorAll('[id]')) seen.set(e.id, (seen.get(e.id) ?? 0) + 1); return [...seen].filter(([, n]) => n > 1).map(([id]) => id); });
  ok(dupIds.length === 0, `with every section open, no element id is used twice (CS-657)${dupIds.length ? `: ${dupIds.join(', ')}` : ''}`);
  await p.getByRole('button', { name: 'Close all' }).click(); await p.waitForTimeout(300);
  ok((await heads()).every((h) => h.endsWith('-')), 'Close all folds every section');
  await p.locator('aside.panel .isec-head', { hasText: 'Size & placement' }).click(); await p.locator('aside.panel .isec-head', { hasText: 'Openings' }).click();
  // A room item from Add reveals its element: the coffered ceiling, then Esc back to the room
  await p.locator('.add-menu .menu-btn').click(); await p.locator('.add-cats button', { hasText: 'Room items' }).first().click(); await p.locator('.add-list .add-row > button:first-child', { hasText: 'Coffered ceiling' }).click(); await p.waitForTimeout(500);
  ok((await heads()).join('|').startsWith('Ceiling+') && await p.locator('aside.panel .insp-head', { hasText: 'Ceiling & coffers' }).count() === 1, `Add › Coffered ceiling shows the ceiling in the inspector: ${(await heads()).join('|')}`);
  await shot('1440-Inspector-ceiling');
  await p.locator('.st-view').click(); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  ok((await heads()).join('|') === 'Whole job+|In this room+', 'Esc goes back to the room');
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
