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
  await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); } });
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
