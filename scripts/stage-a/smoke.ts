// Stage A smoke check of the exact file that would be published (dist-preview/index.html): it starts with no
// page errors, and each project given opens with its cabinets shown and the layout check finished.
// Projects are read from a directory outside the repository (real jobs never enter git); nothing is written.
//   bash scripts/stage-a/run.sh smoke [projects dir]   (run.sh verify runs it on an empty start)
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serveBuild, seedOnLoad } from '../persist';

const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
const KEY = 'cabinet-studio.project.v1';

async function one(label: string, project?: string): Promise<string | null> {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    const url = await serveBuild(ctx);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    if (project) await seedOnLoad(page, KEY, project);
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    let shown = '';
    try {
      await page.waitForFunction(() => /layout issue|No layout issues/i.test(document.body.innerText), undefined, { timeout: 20000 });
      shown = (await page.evaluate(() => document.body.innerText.match(/[^\n]*layout issue[^\n]*/i)?.[0] ?? '')).trim();
    } catch { return `${label}: the layout check did not finish within 20 s`; }
    if (errors.length) return `${label}: page errors: ${errors.slice(0, 3).join(' | ')}`;
    console.log(`OK   ${label}: started without errors; ${shown}`);
    return null;
  } finally { await browser.close(); }
}

const dir = process.argv[2];
const fails: string[] = [];
const blank = await one('empty start'); if (blank) fails.push(blank);
if (dir) for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const text = readFileSync(join(dir, f), 'utf8');
  try { JSON.parse(text); } catch { fails.push(`${f}: not JSON`); continue; }
  const r = await one(f, text); if (r) fails.push(r);
}
for (const f of fails) console.log('FAIL ' + f);
console.log(fails.length ? `${fails.length} failed` : 'Smoke check passed');
process.exit(fails.length ? 1 : 0);
