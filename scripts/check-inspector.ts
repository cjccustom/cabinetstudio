// CS-654 W4 field parity: the docked inspector shows every field and button the floating Editor showed.
//
//   npm run build:preview && npm run check:inspector -- --write   record the Editor's fields (pre-W4 build only)
//   npm run build:preview && npm run check:inspector              check the docked inspector against that record
//
// Every item in Design's Add palette (each catalog cabinet, each room item, each wall finish) is added to a
// fresh copy of the sample kitchen. In the record, its Editor is opened (directly, or with "All details…") and
// every tab is read. In the check, the docked inspector's sections are all expanded and read. A field is a
// control's role and name with digits folded, as in check:layout. The Editor's own chrome (Done, the ‹ ›
// cabinet stepper and its tab strip) is not a field; each Editor tab must come back as a section heading.
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import { goTo } from './nav';
import { aliases, names } from './names';

const FILE = 'docs/development/ui-workspace/editor-fields.json';
const write = process.argv.includes('--write');
const only = process.env.ONLY;
const chrome = new Set(['button:Done', 'button:‹', 'button:›']);
const skipCats = new Set(['Recent', 'My cabinets', 'Furniture & parts']);

let failed = 0, passed = 0;
const check = (what: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); };

interface Rec { sections: string[]; fields: string[] }

async function main() {
  const file = pathToFileURL(resolve('dist-preview/index.html'));
  const require = createRequire(resolve('package.json'));
  const pw = require('playwright') as typeof import('playwright');
  const shell = existsSync('/opt/pw-browsers') ? readdirSync('/opt/pw-browsers').find((d) => /^chromium_headless_shell-\d/.test(d)) : undefined;
  const exe = process.env.PW_CHROMIUM ?? (shell ? readdirSync(`/opt/pw-browsers/${shell}`).map((d) => `/opt/pw-browsers/${shell}/${d}/headless_shell`).find((f) => existsSync(f)) : undefined);
  const browser = await pw.chromium.launch(exe ? { executablePath: exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
  const errors: string[] = [];
  const fresh = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => void d.dismiss());
    // The fields don't depend on the 3D view: the app's 2D mode keeps the run quick without a GPU
    await page.goto(`${file.href}?graphics=2d`);
    await page.waitForTimeout(2000);
    await goTo(page, 'design', 400);
    return page;
  };
  const palette = async (p: Page, cat: string) => {
    await p.locator('.stage').click({ position: { x: 5, y: 5 } }).catch(() => undefined);
    await p.keyboard.press('Escape');
    await p.keyboard.press('a'); await p.waitForTimeout(300);
    await p.locator('.add-cats button', { hasText: cat }).first().click(); await p.waitForTimeout(150);
  };

  // Every target the palette offers
  const targets: [string, string][] = [];
  {
    const p = await fresh();
    await palette(p, 'Base');
    const cats = (await p.locator('.add-cats button').allInnerTexts()).map((s) => s.replace(/\s+\d+$/, '').trim()).filter((c) => !skipCats.has(c));
    for (const c of cats) {
      await p.locator('.add-cats button', { hasText: c }).first().click(); await p.waitForTimeout(120);
      for (const t of await p.locator('.add-list .add-row > button:first-child').allInnerTexts()) targets.push([c, t.split('\n')[0].replace(/\s*✓$/, '').trim()]);
    }
    await p.context().close();
  }
  console.log(`${targets.length} things to add`);

  const rec: Record<string, Rec> = write ? {} : JSON.parse(readFileSync(FILE, 'utf8'));
  for (const [cat, item] of targets) {
    const key = `${cat} › ${item}`;
    if (only && !key.includes(only)) continue;
    const p = await fresh();
    await palette(p, cat);
    await p.locator('.add-list .add-row > button:first-child', { hasText: item }).first().click();
    await p.waitForTimeout(700);
    if (write) {
      if (!(await p.locator('.editor-win').count())) {
        const all = p.locator('aside.panel button', { hasText: 'All details' });
        if (await all.count()) { await all.first().click(); await p.waitForTimeout(500); }
      }
      if (!(await p.locator('.editor-win').count())) { console.log(`--   ${key}: no editor (nothing to compare)`); await p.context().close(); continue; }
      const tabs = p.locator('.editor-win .editor-tabs [role=tab]');
      const sections = await tabs.allInnerTexts();
      const fields = new Set<string>();
      for (let i = 0; i < Math.max(1, sections.length); i++) {
        if (sections.length) { await tabs.nth(i).click(); await p.waitForTimeout(250); }
        for (const n of await names(p, '.editor-win .editor-body')) if (!chrome.has(n)) fields.add(n);
        for (const n of await names(p, '.editor-win .editor-bar')) if (!chrome.has(n)) fields.add(n);
      }
      rec[key] = { sections, fields: [...fields].sort() };
      writeFileSync(FILE, JSON.stringify(rec, null, 1) + '\n');
      console.log(`rec  ${key}: ${sections.length} tabs, ${fields.size} fields`);
    } else {
      const want = rec[key];
      if (!want) { console.log(`--   ${key}: not in the record`); await p.context().close(); continue; }
      check(`${key}: no floating editor`, (await p.locator('.editor-win').count()) === 0);
      // Every section open (a section can reveal more sections, so go round until none is shut)
      for (let round = 0; round < 6; round++) {
        const shut = p.locator('aside.panel .isec-head[aria-expanded="false"]');
        const n = await shut.count();
        if (!n) break;
        for (let i = n - 1; i >= 0; i--) await shut.nth(i).click().catch(() => undefined);
        await p.waitForTimeout(250);
      }
      const have = new Set([...await names(p, 'aside.panel'), ...await aliases(p, 'aside.panel')]);
      const heads = new Set((await p.locator('aside.panel .isec-head').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim()));
      const missing = want.fields.filter((f) => !have.has(f));
      const noSec = want.sections.filter((s) => !heads.has(s));
      check(`${key}: all ${want.fields.length} Editor fields in the inspector`, missing.length === 0, missing.join(' | '));
      if (want.sections.length) check(`${key}: each Editor tab is a section (${want.sections.join(', ')})`, noSec.length === 0, `missing ${noSec.join(', ')}; have ${[...heads].join(', ')}`);
    }
    await p.context().close();
  }
  if (write) { writeFileSync(FILE, JSON.stringify(rec, null, 1) + '\n'); console.log(`Wrote ${FILE}: ${Object.keys(rec).length} things`); }
  check('no script errors', errors.length === 0, errors.slice(0, 3).join(' / '));
  await browser.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
void main();
