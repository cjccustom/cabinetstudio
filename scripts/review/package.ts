// Finishes the review package in review-build/: representative presentation packages (standalone HTML,
// and the same printed to PDF by a test browser), the Phase 6 report and requirement matrix, the test
// results, a check that nothing real is in any file, and the zip of it all. Run after review:build,
// review:benchmarks and the test run (scripts/review/run-tests.sh).   npm run review:package
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { multiRoom, furnitureJob } from './samples';
import { newPlan, packageHtml, presentationData, presentationJson, presentationPictures, privateFields } from '../../src/model/presentation';
import { presentationDrawings } from '../../src/drawings/presentationDrawings';
import { drawingCss } from '../../src/drawings/draw';
import { customerFindings, externalRefs, imageMetadata } from '../../src/model/customerSafe';
import { normalize } from '../../src/store';
import type { Project } from '../../src/model/types';

const OUT = resolve('review-build');
const SHOP = ['CJC Custom Carpentry (review build: fictional)'];
/** The day the review presentations are issued (fixed, so the packages are the same on every run). */
const ISSUED = new Date(2026, 10, 30);

/** The job as rendered by review:renders (its pictures made by the app's photo render), or the sample without pictures. */
function rendered(key: string, sample: () => Project): { p: Project; renders: boolean } {
  const f = resolve('review-renders', `${key}.json`);
  if (existsSync(f)) return { p: normalize(JSON.parse(readFileSync(f, 'utf8')).project as Project), renders: true };
  return { p: normalize(sample()), renders: false };
}

function presentation(p: Project, title: string, notes: string) {
  const plan = { ...newPlan(p), id: `pres-review-${p.projectId}`, title, notes };
  const d = presentationData(p, plan, ISSUED);
  const { withheld } = presentationPictures(p, plan);
  if (withheld.length) throw new Error(`${title}: pictures held back as out of date: ${withheld.map((w) => w.name).join(', ')}`);
  // The pictures as the app embeds them (the renders are already re-encoded, without metadata)
  const all = p.render?.images ?? [];
  const images: Record<string, string> = Object.fromEntries(all.filter((i) => i.url.startsWith('data:image/')).map((i) => [i.id, i.url]));
  const html = packageHtml(d, { images, elevations: presentationDrawings(p, d), show: plan.show, shop: SHOP, drawingCss });
  const json = presentationJson(d);
  const found = [...customerFindings(html), ...customerFindings(json)], ext = externalRefs(html), meta = Object.values(images).flatMap(imageMetadata), priv = privateFields(JSON.parse(json));
  if (found.length || ext.length || meta.length || priv.length) throw new Error(`The ${title} package isn’t clean: ${[...found.map((f) => f.text), ...ext, ...meta, ...priv].join(' | ')}`);
  return { html, json, d };
}

(async () => {
  if (!existsSync(resolve(OUT, 'Cabinet Studio review.html'))) throw new Error('Run npm run review:build first.');
  // Presentation packages: HTML, its data (JSON), PDF, the PDF's pages as pictures, and the HTML on a phone and a desktop
  const pres = resolve(OUT, 'presentations');
  mkdirSync(pres, { recursive: true });
  const ellery = rendered('ellery', multiRoom), novak = rendered('novak', furnitureJob);
  const items = [
    { file: 'Ellery residence - design presentation', renders: ellery.renders, ...presentation(ellery.p, 'Ellery residence: Design Presentation', 'You asked for a kitchen that feels warmer and works harder: more drawers near the range, a place for the coffee things out of sight, and storage in the mudroom for everyone’s gear.\n\nHere are the two directions we talked about, painted and stained walnut, side by side, with what each includes and its investment.') },
    { file: 'Novak dining table and bench - design presentation', renders: novak.renders, ...presentation(novak.p, 'Novak dining table and bench: Design Presentation', 'A walnut table to seat eight, with a matching bench for the window side. Here is the design as drawn, what it’s made of, how it’s built and finished, and its investment.') },
  ];
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const shots = resolve(pres, 'screenshots');
  mkdirSync(shots, { recursive: true });
  const summary: string[] = [];
  for (const it of items) {
    writeFileSync(join(pres, `${it.file}.html`), it.html);
    writeFileSync(join(pres, `${it.file}.json`), it.json);
    const ctx = await browser.newContext();
    // Offline: nothing outside the file may load
    const outside: string[] = [];
    await ctx.route('**/*', (r) => { if (/^(file|data|about):/.test(r.request().url())) return r.continue(); outside.push(r.request().url()); return r.abort(); });
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(join(pres, `${it.file}.html`)).href, { waitUntil: 'load' });
    const pdfFile = join(pres, `${it.file}.pdf`);
    writeFileSync(pdfFile, await page.pdf({ format: 'Letter', printBackground: true, preferCSSPageSize: true }));
    for (const [name, vp] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
      await page.setViewportSize(vp);
      await page.screenshot({ path: join(shots, `${it.file} - ${name}.png`), fullPage: name === 'desktop' ? false : false });
    }
    await ctx.close();
    if (outside.length) throw new Error(`${it.file} tried to load ${outside.join(', ')}`);
    // The PDF's pages as pictures, and its text checked like the HTML
    const stem = join(shots, `${it.file} - pdf page`);
    execSync(`pdftoppm -r 60 -png "${pdfFile}" "${stem}"`);
    const text = execSync(`pdftotext -layout "${pdfFile}" -`).toString();
    const found = customerFindings(text);
    if (found.length) throw new Error(`${it.file}.pdf: ${found.map((f) => f.text).join(' | ')}`);
    const pages = (readFileSync(pdfFile).toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    summary.push(`| ${it.file} | ${it.d.alternatives.map((a) => `${it.d.alternatives.length > 1 ? a.name : 'Your design'} (${a.ref})`).join(', ')} | ${it.d.reference} | ${it.d.alternatives.reduce((n, a) => n + a.pictures.length, 0)} | ${pages} |`);
  }
  await browser.close();
  writeFileSync(join(pres, 'README.md'), `# Representative presentation packages

Made by Cabinet Studio’s presentation code from the fictional samples, issued ${ISSUED.toISOString().slice(0, 10)} (a fixed date, so they’re the same on every run).

| Package | Designs (design reference) | Presentation | Pictures | PDF pages |
|---|---|---|---|---|
${summary.join('\n')}

- **The pictures** are model renderings made by the app’s own Photo render (Quick preview), driven in a test browser with software WebGL (\`npm run review:renders\`): views kept, then every view of every design rendered, by day and in the evening. Nothing is drawn by hand or made by AI. ${items.every((x) => x.renders) ? '' : '**Some samples had no renderings when this was built (run review:renders first).**'}
- **The \`.html\` files** are the downloadable package. They stand alone, with nothing loaded from online (checked by blocking every request), and work on a phone, a desktop or printed.
- **The \`.pdf\` files** are the same packages printed to Letter by the test browser, as the app’s “Print or save as PDF” does. Each printed page after the cover carries the presentation’s reference and its page number.
- **The \`.json\` files** are the same presentation as data (\`${'cabinet-studio.presentation/1'}\`), pictures by id: the shape a tablet’s presenting mode can read later.
- **\`screenshots/\`** has each package on a desktop and a phone, and every PDF page as a picture.
- **The internal alternative** of the Ellery sample (“Budget option (internal)”) was rendered like the others and is in none of these files.
- **Every file was checked:** the HTML, JSON and the PDF’s text for anything internal (costs, labor, margins, suppliers, manufacturing, credentials); the pictures for metadata; nothing online.
`);
  // Documents and test results
  mkdirSync(resolve(OUT, 'docs'), { recursive: true });
  for (const [from, to] of [['docs/audit/phase-6.md', 'phase-6-report.md'], ['docs/audit/phase-6-matrix.md', 'phase-6-requirements-matrix.md'], ['docs/development/CURRENT-SPRINT.md', 'current-sprint.md'], ['docs/development/ISSUE-REGISTER.md', 'issue-register.md'], ['docs/development/VERIFICATION.md', 'verification-register.md'], ['docs/development/PROGRESS.md', 'progress.md']]) if (existsSync(from)) copyFileSync(from, resolve(OUT, 'docs', to));
  if (existsSync(resolve(OUT, 'test-results.md'))) { /* written by run-tests.sh */ } else writeFileSync(resolve(OUT, 'test-results.md'), '# Test results\n\nRun scripts/review/run-tests.sh to fill this in.\n');
  // Nothing real anywhere: no connector address, live portal host, real addresses, past jobs' names or credentials
  const all: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (!/\.(zip|pdf|png|jpg)$/.test(f)) all.push(p); } };
  walk(OUT);
  const bad = all.filter((f) => /cody-ac4|workers\.dev\/[a-f0-9]{40}|Her rates are fitted to her quotes on|SHOP_KEY=|Bearer [A-Za-z0-9]/.test(readFileSync(f, 'utf8')));
  if (bad.length) throw new Error(`Real details in: ${bad.join(', ')}`);
  const commit = execSync('git rev-parse --short HEAD').toString().trim();
  const zip = `cabinet-studio-review-${commit}.zip`;
  execSync(`cd "${OUT}" && rm -f cabinet-studio-review-*.zip && zip -q -9 -r "${zip}" "Cabinet Studio review.html" "Cabinet Studio review (2D, no WebGL).html" "Customer portal demo.html" README.md test-results.md benchmarks presentations docs`);
  console.log(`Review package: review-build/${zip} (${(statSync(resolve(OUT, zip)).size / 1e6).toFixed(1)} MB), ${all.length} files checked clean`);
})();
