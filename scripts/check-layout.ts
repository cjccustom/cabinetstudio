// CS-654 layout and function inventory, in a real browser on the built app and the sample kitchen.
//
//   npm run build:preview && npm run check:layout            compare with the recorded baseline
//   npm run build:preview && npm run check:layout -- --write record a new baseline (W0 only, or by decision)
//
// Layout: at MacBook and iPad sizes, the header height, the 3D view's size, how much of it other elements
// cover, controls outside the window or hidden under something else, and the controls in each workspace.
// Inventory: every button, tab and field the app shows in each workspace, the design sidebar and panel tabs,
// the full editor's tabs per cabinet kind and each add-toolbar editor. Each later increment must still show
// every recorded item, or say where it went in ui-workspace/inventory-map.json.
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import { goTo } from './nav';

const DIR = 'docs/development/ui-workspace';
const BASE = `${DIR}/layout-baseline.json`;
const INV = `${DIR}/function-inventory.json`;
const MAP = `${DIR}/inventory-map.json`;
const write = process.argv.includes('--write');
const sizes: [string, number, number][] = [['MacBook 1280×800', 1280, 800], ['MacBook 1440×900', 1440, 900], ['MacBook Pro 14 1512×982', 1512, 982], ['iPad landscape 1180×820', 1180, 820], ['iPad portrait 820×1180', 820, 1180]];

let failed = 0, passed = 0;
const check = (what: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); };

/** The view's area that nothing covers, in px². */
const free = (l: { stage: [number, number]; covered: number }) => Math.round(l.stage[0] * l.stage[1] * (1 - l.covered / 100));
interface Layout { header: number; stage: [number, number]; covered: number; outside: number; hidden: number; hiddenNames: string[]; controls: number }

/** Measured in the page: header, 3D view, the share of it under other elements (sampled on a grid), controls
 *  past the window's edge, and controls whose middle is under another element. */
function measure(page: Page): Promise<Layout> {
  return page.evaluate(() => {
    // Content of a closed <details> has a size in Chrome but isn't drawn: not on screen, not under anything
    const shut = (e: Element) => { const d = e.closest('details:not([open])'); return !!d && !e.closest('summary'); };
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !shut(e); };
    const header = Math.round(document.querySelector('.topbar')?.getBoundingClientRect().height ?? 0);
    const stageEl = document.querySelector('.stage');
    const sr = stageEl?.getBoundingClientRect();
    let covered = 0, samples = 0;
    if (sr && sr.width > 0) {
      const view = stageEl!.querySelector('canvas, svg');
      for (let i = 0; i < 40; i++) for (let j = 0; j < 30; j++) {
        const x = sr.left + ((i + 0.5) * sr.width) / 40, y = sr.top + ((j + 0.5) * sr.height) / 30;
        if (x >= innerWidth || y >= innerHeight) continue;
        samples++;
        const top = document.elementFromPoint(x, y);
        const onView = !!top && (top === view || (view && view.contains(top)) || top === stageEl || (top.contains(view!) && stageEl!.contains(top)));
        if (!onView) covered++;
      }
    }
    const controls = [...document.querySelectorAll('button, input, select, textarea, [role=tab], a[href]')].filter(vis);
    let outside = 0, hidden = 0; const hiddenNames: string[] = [];
    for (const c of controls) {
      const r = c.getBoundingClientRect();
      if (r.left < -1 || r.right > innerWidth + 1) { outside++; continue; }
      if (r.top < 0 || r.bottom > innerHeight) continue; // below the fold: scrolls into view
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && top !== c && !c.contains(top) && !top.contains(c)) { hidden++; if (hiddenNames.length < 6) hiddenNames.push((c.getAttribute('aria-label') || c.textContent || c.tagName).trim().slice(0, 30)); }
    }
    return { header, stage: [Math.round(sr?.width ?? 0), Math.round(sr?.height ?? 0)] as [number, number], covered: samples ? Math.round((covered / samples) * 100) : 0, outside, hidden, hiddenNames, controls: controls.length };
  });
}

/** Every visible control's name in the page, digits folded so counts don't matter. */
function names(page: Page, scope = 'body'): Promise<string[]> {
  return page.evaluate((scope) => {
    const root = document.querySelector(scope) ?? document.body;
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const name = (e: Element) => {
      const h = e as HTMLInputElement;
      const lab = h.labels?.[0]?.textContent || (e.closest('label')?.textContent) || '';
      const n = e.getAttribute('aria-label') || (e.tagName === 'BUTTON' || e.getAttribute('role') === 'tab' || e.tagName === 'A' ? e.textContent : '') || lab || h.placeholder || e.getAttribute('title') || h.id || '';
      return n.replace(/\s+/g, ' ').replace(/\d+([.,/]\d+)*/g, '#').trim().slice(0, 60);
    };
    const kind = (e: Element) => (e.getAttribute('role') === 'tab' ? 'tab' : e.tagName === 'INPUT' ? `input:${(e as HTMLInputElement).type}` : e.tagName.toLowerCase());
    return [...root.querySelectorAll('button, input, select, textarea, [role=tab], a[href]')].filter(vis).map((e) => `${kind(e)}:${name(e)}`).filter((s) => !s.endsWith(':'));
  }, scope);
}

async function main() {
  const file = pathToFileURL(resolve('dist-preview/index.html'));
  if (!existsSync(file)) { console.log('Build first: npm run build:preview'); process.exit(1); }
  const require = createRequire(resolve('package.json'));
  const pw = require('playwright') as typeof import('playwright');
  const shell = existsSync('/opt/pw-browsers') ? readdirSync('/opt/pw-browsers').find((d) => /^chromium_headless_shell-\d/.test(d)) : undefined;
  const exe = process.env.PW_CHROMIUM ?? (shell ? readdirSync(`/opt/pw-browsers/${shell}`).map((d) => `/opt/pw-browsers/${shell}/${d}/headless_shell`).find((f) => existsSync(f)) : undefined);
  const browser = await pw.chromium.launch(exe ? { executablePath: exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
  const errors: string[] = [];
  const fresh = async (w: number, h: number) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => void d.dismiss());
    await page.goto(file.href);
    await page.waitForTimeout(2500);
    return page;
  };
  // Screens keep the names the W0 baseline recorded them under; the shell reaches them by mode
  const screens: [string, string][] = [['Dashboard', 'dash'], ['Clients', 'clients'], ['Design', 'design'], ['Sheet cutlist', 'cutlist'], ['Orders', 'orders'], ['Solid wood', 'faceframe'], ['Quote', 'quote'], ['Drawings', 'drawings'], ['Rendering', 'render'], ['Part builder', 'parts'], ['Furniture builder', 'furniture'], ['Job & clock', 'job'], ['Money', 'money'], ['Business', 'biz'], ['Settings', 'settings']];
  const tabs = screens.map(([t]) => t);
  const goTab = (page: Page, t: string) => goTo(page, screens.find(([n]) => n === t)![1], 0);

  // ── Layout ─────────────────────────────────────────────────────────────────
  const layout: Record<string, Record<string, Layout>> = {};
  for (const [label, w, h] of sizes) {
    const page = await fresh(w, h);
    layout[label] = {};
    for (const t of tabs) { await goTab(page, t); await page.waitForTimeout(500); layout[label][t] = await measure(page); }
    await page.context().close();
  }
  const d = layout['MacBook 1280×800'].Design;
  console.log(`Design at 1280×800: header ${d.header} px, 3D view ${d.stage.join('×')}, ${d.covered}% covered, ${d.outside} controls past the edge, ${d.hidden} under something (${d.hiddenNames.join(', ')}), ${d.controls} controls`);
  // What the person can actually see of the model: the view's area less what covers it, per window size
  for (const [label, w, h] of sizes) {
    const x = layout[label].Design;
    console.log(`Design unobstructed at ${label}: ${x.stage.join('×')} view, ${x.covered}% covered, ${free(x).toLocaleString('en-US')} px² clear = ${Math.round((free(x) / (w * h)) * 100)}% of the window`);
  }

  // ── Inventory ──────────────────────────────────────────────────────────────
  const inv: Record<string, string[]> = {};
  const add = (where: string, list: string[]) => { inv[where] = [...new Set([...(inv[where] ?? []), ...list])].sort(); };
  {
    const page = await fresh(1440, 900);
    for (const t of tabs) {
      await goTab(page, t); await page.waitForTimeout(400);
      add(t, await names(page, '.app'));
      // One level of tabs and sub-pages inside the workspace (not the workspace or view tabs)
      // Visible tabs only: the Add palette's category tabs are in the page while it is shut (0×0) and are recorded
      // through the toolbar's menus below; clicking them here only waited out the click timeout, once per tab
      const inner = page.locator('.app > :not(.topbar) [role=tab]:visible');
      // W5: folding sections on screen (the room's settings under the empty inspector, the Library's groups) are
      // opened before recording, as the inspector's are below
      const unfold = async () => { for (let r = 0; r < 4; r++) { const c = page.locator('.app .isec-head[aria-expanded="false"]'); const n = await c.count(); if (!n) break; for (let i = n - 1; i >= 0; i--) await c.nth(i).click().catch(() => undefined); await page.waitForTimeout(150); } };
      for (let i = 0; i < await inner.count(); i++) { await inner.nth(i).click().catch(() => undefined); await page.waitForTimeout(250); add(t, await names(page, '.app')); if (t === 'Design') { await unfold(); add(t, await names(page, '.app')); } }
      // The design toolbar's and status bar's menus and popovers: what moved into them is still there
      if (t === 'Design') {
        const btns = page.locator('.toolbar .menu-btn, .statusbar .menu-btn');
        for (let i = 0; i < await btns.count(); i++) {
          await btns.nth(i).click(); await page.waitForTimeout(300);
          const label = (await btns.nth(i).innerText()).replace(/\s+/g, ' ').replace(/[▾\d]/g, '').trim();
          add(`Design › ${label} ▾`, await names(page, '.menu-pop, .pop-panel:not([hidden])'));
          if (label.startsWith('Add')) for (const c of await page.locator('.add-cats button').allInnerTexts()) {
            await page.locator('.add-cats button', { hasText: c.replace(/\s*\d+$/, '') }).first().click(); await page.waitForTimeout(150);
            add(`Design › Add ▾ › ${c.replace(/\s*\d+$/, '')}`, await names(page, '.pop-panel:not([hidden])'));
          }
          await page.keyboard.press('Escape'); await page.waitForTimeout(150);
        }
      }
      if (t === 'Business') for (const link of ['Financial baseline', 'Expense review', 'Bank rules', 'New shop and CNC', 'Owner’s time and the CNC', 'Sales pipeline', 'Manufacturing orders']) {
        await page.getByText(link, { exact: true }).first().click().catch(() => undefined); await page.waitForTimeout(250); add(`Business › ${link}`, await names(page, '.app'));
      }
    }
    await page.context().close();
  }
  // The full editor, opened from each add-toolbar button on a fresh copy of the sample kitchen; for a cabinet,
  // stepping through the job reaches every kind the sample has
  const roomItems = async (p: Page) => { await p.keyboard.press('a'); await p.waitForTimeout(300); await p.locator('.add-cats button', { hasText: 'Room items' }).click(); await p.waitForTimeout(150); };
  const addButtons = await (async () => { const p = await fresh(1440, 900); await goTab(p, 'Design'); await roomItems(p); const l = await p.locator('.add-list .add-row > button:first-child').allInnerTexts(); await p.context().close(); return l.map((s) => s.replace(/\s*✓$/, '').trim()); })();
  for (const b of addButtons) {
    const page = await fresh(1440, 900);
    await goTab(page, 'Design');
    await roomItems(page);
    await page.locator('.add-list .add-row > button:first-child', { hasText: b }).first().click();
    await page.waitForTimeout(500);
    // W4: what was added opens in the docked inspector (the floating editor is retired). Every folding section
    // is opened before recording; for a cabinet, stepping through the job reaches every kind the sample has.
    const openAll = async () => { for (let r = 0; r < 6; r++) { const c = page.locator('aside.panel .isec-head[aria-expanded="false"]'); const n = await c.count(); if (!n) break; for (let i = n - 1; i >= 0; i--) await c.nth(i).click().catch(() => undefined); await page.waitForTimeout(150); } };
    const steps = b === 'Island' ? await page.evaluate(() => Number(/of (\d+)/.exec(document.querySelector('aside.panel .editor-step')?.textContent ?? '')?.[1] ?? 1)) : 1;
    for (let s = 0; s < steps; s++) {
      await openAll();
      add(`Inspector (${b})`, await names(page, 'aside.panel'));
      if (steps > 1) { await page.getByRole('button', { name: 'Next cabinet' }).click().catch(() => undefined); await page.waitForTimeout(300); }
    }
    // The panel's other tabs for what was added
    // W6: the right panel's Cut list and Orders tabs moved to Shop › Cut lists and Shop › Orders; what they showed
    // for this job is recorded there, under the same places as before
    add('Design panel › Cabinet', await names(page, 'aside.panel'));
    await goTab(page, 'Orders'); await page.waitForTimeout(400); add('Design panel › Orders', await names(page, '.app'));
    await goTab(page, 'Sheet cutlist'); await page.waitForTimeout(400); add('Design panel › Cut list', await names(page, '.app'));
    await page.context().close();
  }
  const total = Object.values(inv).reduce((n, l) => n + l.length, 0);
  console.log(`Inventory: ${Object.keys(inv).length} places, ${total} entries, ${new Set(Object.values(inv).flat()).size} distinct names`);

  if (write) {
    writeFileSync(BASE, JSON.stringify({ recorded: new Date().toISOString().slice(0, 10), layout }, null, 1) + '\n');
    writeFileSync(INV, JSON.stringify(inv, null, 1) + '\n');
    console.log(`Wrote ${BASE} and ${INV}`);
  } else {
    // Every recorded name must still be somewhere, or mapped to where it went
    const base = JSON.parse(readFileSync(INV, 'utf8')) as Record<string, string[]>;
    const map = existsSync(MAP) ? JSON.parse(readFileSync(MAP, 'utf8')) as Record<string, string> : {};
    const now = new Set(Object.values(inv).flat());
    const missing = [...new Set(Object.values(base).flat())].filter((n) => !now.has(n) && !(n in map));
    check('every function in the inventory is still shown, or mapped', missing.length === 0, missing.join(' | '));
    const b = JSON.parse(readFileSync(BASE, 'utf8')).layout as typeof layout;
    for (const [label] of sizes) for (const t of tabs) {
      const was = b[label]?.[t], is = layout[label][t];
      if (!was) continue;
      check(`${label} ${t}: no more controls past the edge or under something`, is.outside <= was.outside && is.hidden <= was.hidden, `${was.outside}/${was.hidden} → ${is.outside}/${is.hidden}`);
    }
    for (const [label] of sizes) {
      const was = b[label]?.Design, is = layout[label].Design;
      if (was) check(`${label} Design: no less unobstructed view`, free(is) >= free(was) * 0.98, `${free(was).toLocaleString('en-US')} → ${free(is).toLocaleString('en-US')} px²`);
    }
    const bd = b['MacBook 1280×800'].Design;
    check('Design at 1280×800: the 3D view is no smaller and no more covered', d.stage[0] * d.stage[1] >= bd.stage[0] * bd.stage[1] * 0.98 && d.covered <= bd.covered, `${bd.stage.join('×')} ${bd.covered}% → ${d.stage.join('×')} ${d.covered}%`);
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
void main();
