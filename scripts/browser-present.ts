// Presenting in a real browser (the built app): which alternatives the client may see (an internal one
// never goes out), the downloaded package read back as a file (every picture embedded with no metadata,
// nothing online it depends on, an AI picture labelled and next to its model rendering, the sections and
// alternatives chosen, no terms of its own), opened offline, on a phone and printed to PDF; then
// presenting full screen with prices, and switching designs in 3D. Sample kitchen, a fictional customer.
//   npm run build:preview && npm run check:browser-present
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { addAlt, altTabs, switchAlt } from '../src/model/alternatives';
import { customerFindings, externalRefs, imageMetadata } from '../src/model/customerSafe';
import { designKeyFor } from '../src/model/rendering';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };

/** A solid-color PNG, optionally carrying a text chunk (as a camera or editor might leave). */
function png(rgb: [number, number, number], text?: string): string {
  const w = 64, h = 40;
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  const parts = [Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', ihdr), ...(text ? [chunk('tEXt', Buffer.from(`Comment\0${text}`, 'latin1'))] : []), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))];
  return `data:image/png;base64,${Buffer.concat(parts).toString('base64')}`;
}

(async () => {
  let p = normalize(sampleProject());
  p = { ...p, name: 'Presentation test', client: { ...(p.client ?? {}), first: 'Fictional', last: 'Customer' } as never };
  p = addAlt(p, 'Stained walnut');
  p = { ...p, settings: { ...p.settings, finish: 'stain', woodSpecies: 'Walnut', pullFinish: 'polished-brass' } };
  p = addAlt(p, 'Internal budget option');
  const [A, W, I] = altTabs(p).map((t) => t.id);
  p = switchAlt(p, W);
  // Model renderings carry their design's key, as the photo render stamps it (6.5: one without is unverified and held back)
  const pic = (id: string, extra: { source?: string; altId?: string }, rgb: [number, number, number], text?: string) => ({ id, kind: 'rendering', url: png(rgb, text), name: id, note: '', at: 1, shotId: 's1', ...(extra.source === 'model' ? { design: designKeyFor(p, extra.altId) } : {}), ...extra });
  p = { ...p, render: { ...(p.render ?? {}), shots: [{ id: 's1', name: 'From the doorway', pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 50, aspect: 1.6 }], images: [
    pic('m1', { source: 'model', altId: A, altName: 'Design A', mood: 'day', note: 'Painted, from the doorway' }, [200, 190, 170], 'Software: renderer; margin 35% labor rate $85/hr'),
    pic('m1e', { source: 'model', altId: A, altName: 'Design A', mood: 'evening', note: 'Painted, evening' }, [90, 80, 60]),
    pic('m2', { source: 'model', altId: W, altName: 'Stained walnut', mood: 'day', note: 'Walnut, from the doorway' }, [120, 80, 50]),
    pic('m3', { source: 'model', altId: I, altName: 'Internal budget option', mood: 'day', note: 'Budget option view' }, [10, 120, 10]),
    pic('ai1', { source: 'ai', altId: A, fromId: 'm1', note: 'Painted, styled with the room' }, [220, 200, 180]),
    pic('ai2', { source: 'ai', altId: A, fromId: 'gone', note: 'Orphan AI picture' }, [250, 0, 250]),
  ] } } as never;
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((proj) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('cabinet-studio.project.v1', JSON.stringify(proj)); localStorage.setItem('cabinet-studio.mode', 'render'); sessionStorage.setItem('seeded', '1'); } }, p);
  await page.goto(pathToFileURL(resolve('dist-preview/index.html')).href);
  await page.waitForSelector('text=Presentation', { timeout: 15000 });
  const altBoxes = page.locator('fieldset:has-text("Design alternatives cleared") input[type=checkbox]');
  eq('the presentation set-up lists the three designs, none cleared for the client yet', `${await altBoxes.count()}|${(await altBoxes.evaluateAll((els) => els.filter((e) => (e as HTMLInputElement).checked).length))}`, '3|0');
  await page.click('button:has-text("Download presentation")');
  await page.waitForSelector('text=Clear at least one design alternative');
  eq('nothing cleared: nothing goes out', true, true);
  await altBoxes.nth(0).check(); await altBoxes.nth(1).check();
  // Something internal in the notes: shown before it goes, and nothing downloads when the owner says no
  await page.fill('textarea[placeholder^="What we heard"]', 'Keep our margin above 30% on this one.');
  await page.click('button:has-text("Download presentation")');
  await page.waitForSelector('[role=alertdialog]:has-text("reads like something internal")');
  eq('internal wording in a note is caught before the package goes', /margin/.test(await page.locator('[role=alertdialog]').textContent() ?? ''), true);
  await page.click('[role=alertdialog] button:has-text("Cancel")');
  await page.waitForSelector('text=Not downloaded');
  await page.fill('textarea[placeholder^="What we heard"]', 'You asked for a warmer kitchen with more drawers.');
  const fetchPkg = async () => { const dl = page.waitForEvent('download'); await page.click('button:has-text("Download presentation")'); const f = await (await dl).path(); return { file: f!, html: f ? readFileSync(f, 'utf8') : '' }; };
  const { file, html } = await fetchPkg();
  eq('the package: the two cleared designs, prices, the comparison, the notes, elevations', [html.includes('Stained walnut'), html.includes('Design A'), /\$\d{1,3}(,\d{3})+/.test(html), html.includes('Side by side'), html.includes('warmer kitchen'), html.includes('<svg')].join(), 'true,true,true,true,true,true');
  eq('…the internal design isn’t in it anywhere (name or picture)', /Internal budget option|Budget option view/.test(html), false);
  eq('…nothing internal in its words, attributes, comments or drawings', customerFindings(html).map((f) => f.text).join(' | '), '');
  eq('…and no terms of its own (no validity period)', /\b(30 days|valid (for|until|through)|expires?)\b/i.test(html), false);
  const srcs = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  eq('every picture is embedded; nothing it needs is online', `${srcs.length > 0 && srcs.every((s) => s.startsWith('data:image/'))}|${externalRefs(html).length}`, 'true|0');
  eq('…and none carries metadata (the planted comment is gone)', `${srcs.flatMap(imageMetadata).length}|${/labor rate|85\/hr/.test(Buffer.from(html).toString())}`, '0|false');
  const ai = html.indexOf('class="ai"');
  eq('the AI picture: labelled, once, right after the model rendering it was made from; one with no model rendering left out', [(html.match(/class="ai"/g) ?? []).length === 1, ai > html.indexOf('Painted, from the doorway'), !html.includes('Orphan AI picture'), /may differ from the engineered design/.test(html)].join(), 'true,true,true,true');
  eq('the same view of each design side by side, and by day and evening, all embedded', `${/<h2>Side by side[\s\S]*From the doorway[\s\S]*<img src="data:image/.test(html)}|${/<h2>Day and evening[\s\S]*<img src="data:image/.test(html)}`, 'true|true');
  // Offline, on a phone, printed
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const outside: string[] = [];
  await ctx.route('**/*', (r) => { if (r.request().url().startsWith('file:')) return r.continue(); outside.push(r.request().url()); return r.abort(); });
  const off = await ctx.newPage();
  await off.goto(pathToFileURL(file).href);
  await off.waitForLoadState('load');
  eq('offline: every picture shows, nothing is fetched', `${await off.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))}|${outside.length}`, 'true|0');
  eq('on a phone: nothing scrolls sideways', await off.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  const pdf = await off.pdf({ format: 'Letter', printBackground: true });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  eq('printed to PDF: several pages, the pictures and drawings included', pages >= 3 && pdf.length > 50_000, true);
  await ctx.close();
  // Print or save as PDF: the same package, printed from a hidden frame (the print window stubbed here)
  await page.evaluate(() => { const proto = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc')!; Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', { set(v: string) { proto.set!.call(this, v); this.addEventListener('load', () => { const w = this.contentWindow as Window & { print: () => void }; w.print = () => { (window as unknown as { __printed?: string }).__printed = w.document.body.innerText.slice(0, 400); }; }, { once: true, capture: true }); }, get() { return proto.get!.call(this); }, configurable: true }); });
  await page.click('button:has-text("Print or save as PDF")');
  await page.waitForFunction(() => !!(window as unknown as { __printed?: string }).__printed, null, { timeout: 15000 }).catch(() => {});
  eq('Print or save as PDF: the package goes to the print window (where Save as PDF makes the PDF)', /Design Presentation|Prepared for/.test(await page.evaluate(() => (window as unknown as { __printed?: string }).__printed ?? '')), true);
  // What's included follows the set-up: no prices, and only one design
  await page.click('fieldset:has-text("Include") label:has-text("Prices") input');
  await altBoxes.nth(1).uncheck();
  const two = (await fetchPkg()).html;
  eq('the sections and designs chosen: prices off, one design (no side by side)', [/Price:|\$\d{1,3}(,\d{3})+/.test(two.replace(/<style>[\s\S]*?<\/style>/, '')), two.includes('Side by side'), two.includes('Stained walnut')].join(), 'false,false,false');
  await page.click('fieldset:has-text("Include") label:has-text("Prices") input');
  await altBoxes.nth(1).check();
  // Presenting
  await page.click('button.primary:has-text("Present")');
  await page.waitForSelector('.present');
  eq('presenting: full screen, with the two cleared designs to switch between', await page.locator('.present-tools [role=group] button').count(), 2);
  await page.click('.present-bar button:has-text("Side by side")');
  eq('side by side: finish, doors, hardware, tops, lighting and price for each design', (await page.locator('.present-cmp th').allTextContents()).filter((t) => /Finish|Doors|Hardware|Tops|Lighting|Price/.test(t)).length, 6);
  await page.click('.present-bar button:has-text("Price")');
  eq('prices: one per design', await page.locator('.present-price').count(), 2);
  eq('the notes for the customer are there', /warmer kitchen/.test(await page.locator('.present-notes').textContent() ?? ''), true);
  eq('…and the internal design isn’t', /Internal budget option/.test(await page.locator('.present').textContent() ?? ''), false);
  await page.click('.present-bar button:has-text("3D")');
  await page.waitForTimeout(800);
  const before = await page.locator('.present-tools [role=group] button[aria-pressed=true]').textContent();
  await page.locator('.present-tools [role=group] button[aria-pressed=false]').click();
  await page.waitForTimeout(800);
  const after = await page.locator('.present-tools [role=group] button[aria-pressed=true]').textContent();
  eq('switching designs in 3D', before !== after, true);
  await page.click('.present-bar button:has-text("Exit")');
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.project.v1'))) ?? '{}') as { presentations?: { how: string }[]; clientAlts?: string[] };
  eq('the presentations are noted on the job (two packages, one printed, and in person)', (saved.presentations ?? []).map((x) => x.how).join(), 'package,package,package,in person');
  eq('…and which designs are cleared is kept with the job', (saved.clientAlts ?? []).sort().join(), [A, W].sort().join());
  eq('no script errors', errors.join(' / '), '');
  await browser.close();
  console.log(failed ? `${failed} of ${failed + passed} presentation checks FAILED` : `All ${passed} presentation checks passed`);
  if (failed) process.exit(1);
})();
