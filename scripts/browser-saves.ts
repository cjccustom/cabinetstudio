// Saving in a real browser, the built app with a stand-in for the claude.ai connectors (an in-memory
// Dropbox, and the portal's text-file tool with its revision check): storage full on this device, a
// save that meets a newer save from another device, a save that fails partway, a design from a newer
// Cabinet Studio, and the portal not there so the connector saves. A made-up client only.
//
//   npm run build:preview && npm run check:browser
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { folderName } from '../src/model/client';
import type { Project } from '../src/model/types';
import { fileMenu, goTo } from './nav';

let failed = 0, passed = 0;
const check = (what: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); };

const client = { first: 'Test', last: 'Sample', partner: '', location: 'Testville', address: '1 Test Rd', phone: '', phone2: '', email: 'test@example.com', source: '', metOn: '', scope: '', notes: '' };
const folder = `/CJC/Jobs/To quote/${folderName(client as never)}`;
const DESIGN = `${folder}/Cabinet Studio design.json`;
const base = (patch: Partial<Project> = {}): Project => ({ ...normalize(sampleProject()), name: 'Browser save test', client: client as never, dropbox: { id: 'id:folder1', path: folder, stage: 'quote', rev: 'r1' }, ...patch });

interface Opts { project: Project; remote: Record<string, { rev: string; content: string }>; fail?: string; portal?: 'ok' | 'missing'; full?: boolean }

/** The page's stand-in for claude.ai: window.claude.use('mcp') with Dropbox and the portal, storage and failures set per case. */
function stub(o: Opts) {
  const w = window as unknown as Record<string, unknown>;
  const files: Record<string, { rev: string; content: string }> = { ...o.remote };
  let n = 10;
  const state = { files, fail: o.fail ?? '', portal: o.portal ?? 'ok', full: !!o.full, calls: [] as string[] };
  w.__fake = state;
  try {
    localStorage.clear();
    localStorage.setItem('cabinet-studio.project.v1', JSON.stringify(o.project));
    localStorage.setItem('cabinet-studio.savedSig.v1', 'not-saved');
    localStorage.setItem('cabinet-studio.mode', 'design');
  } catch { /* fine */ }
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k: string, v: string) {
    if (state.full && (k === 'cabinet-studio.project.v1' || k === 'cabinet-studio.snapshots.v1')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return set.call(this, k, v);
  };
  const err = (text: string, code = 'tool_error') => Object.assign(new Error(text), { code, result: { content: [{ text }] } });
  const tools: Record<string, (i: Record<string, unknown>) => unknown> = {
    'Dropbox/get_file_metadata': (i) => {
      const p = String(i.path_or_file_id);
      if (p === 'id:folder1') return { metadata_type: 'folder', folder: { path_display: o.project.dropbox!.path, name: o.project.dropbox!.path.split('/').pop() } };
      if (files[p]) return { metadata_type: 'file', file: { rev: files[p].rev } };
      throw err('[NOT_FOUND] path/not_found');
    },
    'Dropbox/delete': (i) => { for (const e of i.entries as { source_path: string }[]) delete files[e.source_path]; return { status: 'complete', delete_result: { entries: [{ entry_status: 'success' }] } }; },
    'Dropbox/create_file': (i) => {
      const p = String(i.path);
      if (state.fail && p.endsWith(state.fail)) throw err('Dropbox: could not write (test)');
      if (files[p]) throw err('[ALREADY_EXISTS] path/conflict');
      files[p] = { rev: `c${++n}`, content: String(i.content) };
      return { file: { path_display: p } };
    },
    'Dropbox/list_folder': () => ({ entries: [] }),
    'CJC Portal/save_text_file': (i) => {
      if (state.portal === 'missing') throw err('not allowed', 'not_in_manifest');
      const p = String(i.path);
      if (state.fail && p.endsWith(state.fail)) throw err('Dropbox didn’t take the file: 500 (test)');
      if (i.rev && files[p] && files[p].rev !== i.rev) throw err(`CONFLICT: the file in Dropbox has changed since revision ${String(i.rev)}.`);
      files[p] = { rev: `p${++n}`, content: String(i.content) };
      return { path: p, rev: files[p].rev, server_modified: new Date().toISOString(), size: 1 };
    },
  };
  const mcp = {
    callTool: async (server: string, tool: string, input: Record<string, unknown>) => {
      state.calls.push(`${server}/${tool}`);
      const fn = tools[`${server}/${tool}`];
      if (!fn) throw err(`Not in this test: ${server}/${tool}`, 'server_unavailable');
      const payload = fn(input);
      return { payload, content: [] };
    },
  };
  w.claude = { use: async (name: string) => (name === 'mcp' ? mcp : null) };
}

async function main() {
  const file = pathToFileURL(resolve('dist-preview/index.html'));
  if (!existsSync(file)) { console.log('Build first: npm run build:preview'); process.exit(1); }
  const require = createRequire(resolve('package.json'));
  const pw = require('playwright') as typeof import('playwright');
  const shell = existsSync('/opt/pw-browsers') ? readdirSync('/opt/pw-browsers').find((d) => /^chromium_headless_shell-\d/.test(d)) : undefined;
  let exe: string | undefined;
  try { exe = process.env.PW_CHROMIUM ?? (shell ? readdirSync(`/opt/pw-browsers/${shell}`).map((d) => `/opt/pw-browsers/${shell}/${d}/headless_shell`).find((f) => existsSync(f)) : undefined); } catch { exe = undefined; }
  const browser = await pw.chromium.launch(exe ? { executablePath: exe } : {});
  const open = async (o: Opts) => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(stub, o as never);
    await page.goto(file.href);
    await page.waitForTimeout(1500);
    const status = () => page.locator('.save-status').innerText();
    const fake = () => page.evaluate(() => (window as unknown as { __fake: { files: Record<string, { rev: string; content: string }>; calls: string[] } }).__fake);
    const setFake = (patch: Record<string, unknown>) => page.evaluate((p) => Object.assign((window as unknown as { __fake: object }).__fake, p), patch);
    return { page, errors, status, fake, setFake };
  };
  const other = { rev: 'r2', content: '{"from":"another device"}' };

  // 1. Storage full on this device: said in the top bar, nothing breaks
  {
    const t = await open({ project: base(), remote: { [DESIGN]: { rev: 'r1', content: '{}' } } });
    await t.setFake({ full: true });
    await fileMenu(t.page, /^Project file/);
    const text = await t.page.locator('#pf-text').inputValue();
    await t.page.locator('#pf-text').fill(text.replace('"Browser save test"', '"Browser save test, edited"'));
    await t.page.getByRole('button', { name: 'Open pasted project' }).click();
    // Local saves are decided asynchronously (CS-660): wait for this one to settle before reading the status
    await t.page.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 10000 }).catch(() => undefined);
    await t.page.waitForTimeout(500);
    check('storage full: the top bar says the design isn’t kept on this device', /Not kept on this device/.test(await t.status()), await t.status());
    check('storage full: no crash', t.errors.length === 0, t.errors.join(' | '));
    await t.page.close();
  }
  // 2. Saved from another device since this one opened it: nothing written until okayed
  {
    const t = await open({ project: base(), remote: { [DESIGN]: other } });
    await t.page.getByRole('button', { name: /Unsaved · Save/ }).click();
    const dialog = t.page.getByText(/saved from somewhere else/);
    await dialog.waitFor({ timeout: 5000 });
    check('conflict: asks before saving over the other device’s save', await dialog.isVisible());
    await t.page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await t.page.waitForTimeout(400);
    check('conflict, declined: the other device’s design is untouched', (await t.fake()).files[DESIGN].content === other.content);
    check('conflict, declined: the top bar offers a retry', /Save failed · retry/.test(await t.status()), await t.status());
    await t.page.getByRole('button', { name: /Save failed · retry/ }).click();
    await t.page.getByRole('button', { name: 'Save over it' }).click();
    await t.page.waitForTimeout(600);
    const f = (await t.fake()).files[DESIGN];
    check('conflict, okayed: this design replaces it', f.content.includes('Browser save test'), f.content.slice(0, 60));
    check('conflict, okayed: saved, through the portal', /Saved to Dropbox/.test(await t.status()) && f.rev.startsWith('p'), `${await t.status()} ${f.rev}`);
    check('conflict: no crash', t.errors.length === 0, t.errors.join(' | '));
    await t.page.close();
  }
  // 3. The design saves, the client sheet doesn't: marked out of date, retried on the next save
  {
    const t = await open({ project: base(), remote: { [DESIGN]: { rev: 'r1', content: '{}' } }, fail: 'Client info.md' });
    await t.page.getByRole('button', { name: /Unsaved · Save/ }).click();
    await t.page.waitForTimeout(800);
    const f = await t.fake();
    check('partial: the design was saved', f.files[DESIGN].content.includes('Browser save test'));
    check('partial: the top bar says documents are out of date', /Documents out of date · retry/.test(await t.status()), await t.status());
    await t.setFake({ fail: '' });
    await t.page.getByRole('button', { name: /Documents out of date · retry/ }).click();
    await t.page.waitForTimeout(800);
    check('partial, retried: the client sheet saved, nothing out of date', !!(await t.fake()).files[`${folder}/Client info.md`] && /Saved to Dropbox/.test(await t.status()), await t.status());
    await t.page.close();
  }
  // 4. A design from a newer Cabinet Studio: read-only here, saved as a separate copy only
  {
    const original = { rev: 'r1', content: '{"version":99,"from":"newer app"}' };
    const t = await open({ project: base({ version: 99 }), remote: { [DESIGN]: original } });
    check('newer design: the top bar says read-only', /Newer design: read-only here/.test(await t.status()), await t.status());
    await t.page.getByRole('button', { name: /Unsaved · Save/ }).click();
    await t.page.getByRole('button', { name: 'Save a separate copy' }).click();
    await t.page.waitForTimeout(800);
    const f = await t.fake();
    const copy = Object.keys(f.files).find((k) => /separate copy/.test(k));
    check('newer design: the original design file is untouched', f.files[DESIGN].content === original.content);
    check('newer design: a separate copy at this version’s schema', !!copy && JSON.parse(f.files[copy].content).version === 4, copy);
    await t.page.close();
  }
  // 5. The portal not there: the connector saves, and says how
  {
    const t = await open({ project: base(), remote: { [DESIGN]: { rev: 'r1', content: '{}' } }, portal: 'missing' });
    await t.page.getByRole('button', { name: /Unsaved · Save/ }).click();
    await t.page.waitForTimeout(800);
    const f = await t.fake();
    const title = await t.page.locator('.save-status span[title]').last().getAttribute('title');
    check('connector fallback: the design saved through the connector', f.files[DESIGN].content.includes('Browser save test') && f.calls.includes('Dropbox/create_file'));
    check('connector fallback: the status says it was the connector (checked, then written)', /connector/.test(title ?? ''), title ?? '');
    await t.page.close();
  }
  await browser.close();
  console.log(failed ? `${failed} of ${failed + passed} browser save checks FAILED` : `All ${passed} browser save checks passed`);
  if (failed) process.exit(1);
}
void main().catch((e) => { console.error(e); process.exit(1); });
