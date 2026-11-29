// Finishes the review package in review-build/: representative presentation packages (standalone HTML,
// and the same printed to PDF by a test browser), the Phase 6 report and requirement matrix, the test
// results, a check that nothing real is in any file, and the zip of it all. Run after review:build,
// review:benchmarks and the test run (scripts/review/run-tests.sh).   npm run review:package
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { multiRoom, furnitureJob } from './samples';
import { newPlan, packageHtml, presentationData, withAlt } from '../../src/model/presentation';
import { wallElevation } from '../../src/drawings/views';
import { drawingCss } from '../../src/drawings/draw';
import { wallNames, wallOrder } from '../../src/model/layout';
import { customerFindings, externalRefs } from '../../src/model/customerSafe';
import type { Project } from '../../src/model/types';

const OUT = resolve('review-build');
const SHOP = ['CJC Custom Carpentry (review build: fictional)'];

function presentation(p: Project, title: string): string {
  const plan = { ...newPlan(p), title, notes: (p.presentation?.notes ?? '') || 'A design presentation for review: the designs, what’s included, the materials and the investment.' };
  const d = presentationData(p, plan);
  const elevations = d.alternatives.flatMap((a) => { const q = withAlt(p, a.id); return wallOrder.filter((w) => q.cabinets.some((c) => c.wall === w)).map((w) => ({ name: `${d.alternatives.length > 1 ? `${a.name}: ` : ''}${wallNames[w]}`, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 6" width="100%" class="dwg" font-family="Helvetica, Arial, sans-serif">${wallElevation(q, w, { x: 0.2, y: 0.2, w: 9.6, h: 5.6 }, 'customer').svg}</svg>` })); });
  const html = packageHtml(d, { images: {}, elevations, show: plan.show, shop: SHOP, drawingCss });
  const found = customerFindings(html), ext = externalRefs(html);
  if (found.length || ext.length) throw new Error(`The ${title} package isn’t clean: ${[...found.map((f) => f.text), ...ext].join(' | ')}`);
  return html;
}

(async () => {
  if (!existsSync(resolve(OUT, 'Cabinet Studio review.html'))) throw new Error('Run npm run review:build first.');
  // Presentation packages, HTML and PDF
  const pres = resolve(OUT, 'presentations');
  mkdirSync(pres, { recursive: true });
  const items = [
    { file: 'Ellery residence - design presentation', html: presentation(multiRoom(), 'Ellery residence: Design Presentation') },
    { file: 'Novak dining table and bench - design presentation', html: presentation(furnitureJob(), 'Novak dining table and bench: Design Presentation') },
  ];
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  for (const it of items) {
    writeFileSync(join(pres, `${it.file}.html`), it.html);
    const page = await browser.newPage();
    await page.setContent(it.html, { waitUntil: 'load' });
    writeFileSync(join(pres, `${it.file}.pdf`), await page.pdf({ format: 'Letter', printBackground: true }));
    await page.close();
  }
  await browser.close();
  writeFileSync(join(pres, 'README.md'), `# Representative presentation packages

Made by Cabinet Studio’s presentation code from the fictional samples: the designs cleared for the client (the internal alternative left out), what’s included, materials and finishes, prices and upgrades, elevations, notes, and the fine print.

- The \`.html\` files are the downloadable package. They stand alone, with nothing loaded from online, and work on a phone, a desktop or printed.
- The \`.pdf\` files are the same packages printed to Letter by a test browser, as the app’s “Print or save as PDF” does through the browser’s print window.

The pictures section appears once renderings have been made in the app (model renderings, and any AI-enhanced pictures, labelled, beside their model rendering). These samples have no renderings, because rendering needs the 3D view.
`);
  // Documents and test results
  mkdirSync(resolve(OUT, 'docs'), { recursive: true });
  for (const [from, to] of [['docs/audit/phase-6.md', 'phase-6-report.md'], ['docs/audit/phase-6-matrix.md', 'phase-6-requirements-matrix.md'], ['docs/development/CURRENT-SPRINT.md', 'current-sprint.md'], ['docs/development/ISSUE-REGISTER.md', 'issue-register.md'], ['docs/development/VERIFICATION.md', 'verification-register.md'], ['docs/development/PROGRESS.md', 'progress.md']]) if (existsSync(from)) copyFileSync(from, resolve(OUT, 'docs', to));
  if (existsSync(resolve(OUT, 'test-results.md'))) { /* written by run-tests.sh */ } else writeFileSync(resolve(OUT, 'test-results.md'), '# Test results\n\nRun scripts/review/run-tests.sh to fill this in.\n');
  // Nothing real anywhere: no connector address, live portal host, real addresses, past jobs' names or credentials
  const all: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (!f.endsWith('.zip') && !f.endsWith('.pdf')) all.push(p); } };
  walk(OUT);
  const bad = all.filter((f) => /cody-ac4|workers\.dev\/[a-f0-9]{40}|Her rates are fitted to her quotes on|SHOP_KEY=|Bearer [A-Za-z0-9]/.test(readFileSync(f, 'utf8')));
  if (bad.length) throw new Error(`Real details in: ${bad.join(', ')}`);
  const commit = execSync('git rev-parse --short HEAD').toString().trim();
  const zip = `cabinet-studio-review-${commit}.zip`;
  execSync(`cd "${OUT}" && rm -f cabinet-studio-review-*.zip && zip -q -9 -r "${zip}" "Cabinet Studio review.html" "Cabinet Studio review (2D, no WebGL).html" "Customer portal demo.html" README.md test-results.md benchmarks presentations docs`);
  console.log(`Review package: review-build/${zip} (${(statSync(resolve(OUT, zip)).size / 1e6).toFixed(1)} MB), ${all.length} files checked clean`);
})();
