// CS-654 W4 field parity: the docked inspector shows every field and button the floating Editor showed.
//
//   npm run build:preview && npm run check:inspector -- --write   record the Editor's fields to editor-fields.new.json (pre-W4 build only)
//   npm run build:preview && npm run check:inspector              check the docked inspector against that record
//
// Every item in Design's Add palette (each catalog cabinet, each room item, each wall finish) is added to a
// fresh copy of the sample kitchen. In the record, its Editor is opened (directly, or with "All details…") and
// every tab is read. In the check, the docked inspector's sections are all expanded and read. A field is a
// control's role and name with digits folded, as in check:layout. The Editor's own chrome (Done, the ‹ ›
// cabinet stepper and its tab strip) is not a field; each Editor tab must come back as a section heading.
//
// W5 hardening: the targets are the RECORD's items, not whatever the Add palette offers today, so an item that
// disappears from the palette fails instead of being skipped; a palette item with no record fails too (unless
// it never had an editor). The record is the original pre-W4 inventory, pinned by its SHA-256: it can't be
// edited or re-recorded in place (the Editor is gone; `--write` now writes a separate file). Representative
// edits (one per kind of inspector) change one field, check that exactly one thing in the design changed,
// and that Undo and Redo put the design back and forward exactly.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import { goTo } from './nav';
import { aliases, names } from './names';

const FILE = 'docs/development/ui-workspace/editor-fields.json';
const OUT = 'docs/development/ui-workspace/editor-fields.new.json';
/** The record taken on the pre-W4 build (W3 final, 2026-12-10). Changing it needs a reviewed reason. */
const RECORD_SHA256 = 'c683d64c02b96baf0c346b34d7c550c68fc9da0e1c9e1f48f59d032b5bd9a722';
/** Palette items that never had an Editor (nothing to compare): they add a finish, not an editable item. */
const noEditor = new Set(['Wall finishes › Beadboard backsplash']);
/** One edit per kind of inspector: [record item, section heading or null, field label, value typed]. */
const edits: [string, string | null, string, string][] = [
  ['Base › Base, drawer over door', 'Size & placement', 'Width', '27'],
  ['Wall › Wall, 1 door', 'Size & placement', 'Height', '36'],
  ['Tall › Tall pantry', 'Size & placement', 'Depth', '20'],
  ['Corners › Lazy susan corner base', 'Corner', 'Along other wall', '30'],
  ['Room items › Pilaster', 'Pilaster', 'Capital block', '4'],
  ['Room items › Mantel', 'Mantel', 'Frieze height', '8'],
  ['Room items › Floating shelf', 'Shelf', 'Solid face', '2'],
  ['Room items › Door or window', null, 'Width', '40'],
  ['Room items › Coffered ceiling', null, 'Coffers across', '4'],
  ['Room items › Rolling ladder', null, 'Rail height (floor to center)', '70'],
  ['Room items › Beadboard', null, 'Height', '20'],
  ['Room items › Lighting', null, 'Cans across (along the back wall)', '5'],
];
const write = process.argv.includes('--write');
const only = process.env.ONLY;
const chrome = new Set(['button:Done', 'button:‹', 'button:›']);
// Deliberate relabels since the frozen record, each tied to its reason. The recorded field must
// appear under its new label, and the old label must be gone (no duplicate field).
const RENAMED: Record<string, string> = {
  // CS-637 (Codex 1580dc5, accepted): the reveal is measured from the case top's underside
  'input:text:Top rail lap below a dropped case top': 'input:text:Top rail reveal below case-top underside (extended rail, #″ ',
};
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
  const offered = new Set(targets.map(([c, i]) => `${c} › ${i}`));
  let run: [string, string][] = targets;
  if (!write) {
    const sha = createHash('sha256').update(readFileSync(FILE)).digest('hex');
    check(`the field record is the original pre-W4 inventory (${Object.keys(rec).length} items, sha256 ${sha.slice(0, 12)}…)`, sha === RECORD_SHA256, `got ${sha}`);
    const gone = Object.keys(rec).filter((k) => !offered.has(k));
    check('every recorded item is still in the Add palette', gone.length === 0, gone.join(' | '));
    const unrecorded = [...offered].filter((k) => !(k in rec) && !noEditor.has(k));
    check('every Add palette item has a record (or never had an editor)', unrecorded.length === 0, unrecorded.join(' | '));
    // Check the record's items, in its order: one that's gone from the palette was failed above, not skipped
    run = Object.keys(rec).filter((k) => offered.has(k)).map((k) => { const i = k.indexOf(' › '); return [k.slice(0, i), k.slice(i + 3)]; });
  }
  for (const [cat, item] of run) {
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
      writeFileSync(OUT, JSON.stringify(rec, null, 1) + '\n');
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
      const missing = want.fields.filter((f) => !have.has(RENAMED[f] ?? f));
      const stale = want.fields.filter((f) => f in RENAMED && have.has(f));
      if (want.fields.some((f) => f in RENAMED)) check(`${key}: renamed fields appear only under their new label`, stale.length === 0, stale.join(' | '));
      const noSec = want.sections.filter((s) => !heads.has(s));
      check(`${key}: all ${want.fields.length} Editor fields in the inspector`, missing.length === 0, missing.join(' | '));
      if (want.sections.length) check(`${key}: each Editor tab is a section (${want.sections.join(', ')})`, noSec.length === 0, `missing ${noSec.join(', ')}; have ${[...heads].join(', ')}`);
      // A representative edit: one change, then Undo and Redo exactly
      const e = edits.find(([k]) => k === key);
      if (e) {
        const [, sec, label, value] = e;
        const project = async () => { await p.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 5000 }).catch(() => undefined); return p.evaluate(() => localStorage.getItem('cabinet-studio.project.v1') ?? ''); };
        const scope = sec ? p.locator('aside.panel section.isec').filter({ has: p.locator(':scope > h3 > button', { hasText: new RegExp(`^${sec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first() : p.locator('aside.panel');
        const box = scope.getByLabel(label, { exact: true }).locator('visible=true').first();
        // Let the add itself settle into storage first
        await p.waitForTimeout(400);
        // A design not yet changed since it was opened isn't in storage yet: undo the edit afterwards to get it
        let before = await project();
        const was = await box.inputValue().catch(() => '?');
        const typed = await box.fill(value, { timeout: 5000 }).then(() => box.press('Tab')).then(() => true, () => false); await p.waitForTimeout(500);
        check(`${key}: “${label}” is there to edit`, typed);
        const after = await project();
        if (!before) { await p.getByRole('button', { name: 'Undo', exact: true }).click(); await p.waitForTimeout(400); before = await project(); await p.getByRole('button', { name: 'Redo', exact: true }).click(); await p.waitForTimeout(400); }
        const a = JSON.parse(before || '{}'), b = JSON.parse(after || '{}');
        const changed = Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
        const items = changed.flatMap((k) => (Array.isArray(a[k]) && Array.isArray(b[k]) ? b[k].filter((x: unknown, i: number) => JSON.stringify(x) !== JSON.stringify(a[k][i])).length + Math.abs(b[k].length - a[k].length) : 1));
        check(`${key}: editing “${label}” ${was} → ${value} changes one thing in the design`, after !== before && items.reduce((n, x) => n + x, 0) === 1 && !changed.some((k) => ['room', 'settings', 'quote', 'finishes', 'name'].includes(k)), `changed ${changed.join(', ') || 'nothing'} (${items.join('+')})`);
        await p.getByRole('button', { name: 'Undo', exact: true }).click(); await p.waitForTimeout(400);
        check(`${key}: one Undo puts the design back exactly, and the box shows ${was} again`, (await project()) === before && (await box.inputValue().catch(() => '?')) === was);
        await p.getByRole('button', { name: 'Redo', exact: true }).click(); await p.waitForTimeout(400);
        check(`${key}: Redo makes the same change again`, (await project()) === after);
      }
    }
    await p.context().close();
  }
  if (write) { writeFileSync(OUT, JSON.stringify(rec, null, 1) + '\n'); console.log(`Wrote ${OUT}: ${Object.keys(rec).length} things (the original record ${FILE} is never overwritten)`); }
  else check(`all ${edits.length} representative edits ran`, edits.every(([k]) => k in rec && offered.has(k)), edits.filter(([k]) => !(k in rec && offered.has(k))).map(([k]) => k).join(' | '));
  check('no script errors', errors.length === 0, errors.slice(0, 3).join(' / '));
  await browser.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
void main();
