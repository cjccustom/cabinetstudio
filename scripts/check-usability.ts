// Work package 6.5, usability: the built app (dist-preview) at a desktop and an iPad in both orientations,
// every main tab with a fictional multi-room job. For each tab and size it counts what gets in the way:
// the page scrolling sideways, controls too small to touch (under 24 px, WCAG 2.5.8), buttons and links
// with no name a screen reader can read, form fields with no label, pictures with no text, where the design
// is saved not in sight, and workspace tabs cut off with no way to reach them. It prints a
// table and, with STRICT=1, fails on anything found. Fictional data only.
//   npm run build:preview && npm run check:usability        (REPORT=path writes the findings as JSON)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { multiRoom } from './review/samples';
import { normalize } from '../src/store';

const sizes = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'iPad landscape', width: 1180, height: 820 }, { name: 'iPad portrait', width: 820, height: 1180 }];
type Found = { tab: string; size: string; overflow: number; small: string[]; unnamed: string[]; unlabelled: string[]; noAlt: number; saveHidden: number; tabsCut: number; errors: string[] };

(async () => {
  const p = normalize(multiRoom());
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const out: Found[] = [];
  for (const sz of sizes) {
    const ctx = await browser.newContext({ viewport: { width: sz.width, height: sz.height }, hasTouch: sz.name !== 'desktop' });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((proj) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('cabinet-studio.project.v1', JSON.stringify(proj)); sessionStorage.setItem('seeded', '1'); } }, p);
    await page.goto(pathToFileURL(resolve('dist-preview/index.html')).href);
    await page.waitForSelector('[role=tablist] [role=tab]', { timeout: 30000 });
    const bar = page.locator('[role=tablist][aria-label=Workspace]');
    const names = await bar.locator('[role=tab]').allTextContents();
    for (const name of names) {
      errors.length = 0;
      await bar.locator('[role=tab]', { hasText: name }).first().click();
      await page.waitForTimeout(700);
      const r = await page.evaluate(() => {
        // Shown: laid out, not hidden, and not inside a collapsed <details> (whose content still has boxes)
        const vis = (e: Element) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); const shut = e.closest('details:not([open])'); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !(shut && !e.closest('summary')); };
        const label = (e: Element) => (e.getAttribute('aria-label') || e.getAttribute('title') || (e as HTMLElement).innerText || e.textContent || e.getAttribute('aria-labelledby') || (e.querySelector('img[alt]') as HTMLImageElement | null)?.alt || '').trim();
        const desc = (e: Element) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.split(/\s+/).filter(Boolean).slice(0, 2).join('.') : ''} "${label(e).slice(0, 30)}"`;
        const controls = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab]')].filter(vis);
        // A link in running text is exempt (WCAG 2.5.8's inline exception), as are check boxes and radio buttons (their label is the target)
        const inline = (e: Element) => e.tagName === 'A' && getComputedStyle(e).display === 'inline';
        const small = controls.filter((e) => { const b = e.getBoundingClientRect(); const t = (e as HTMLInputElement).type; return (t === 'checkbox' || t === 'radio' || inline(e)) ? false : (b.width < 24 || b.height < 24); }).map(desc);
        const unnamed = controls.filter((e) => /^(BUTTON|A)$/.test(e.tagName) || e.getAttribute('role') === 'button').filter((e) => !label(e)).map(desc);
        const unlabelled = controls.filter((e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)).filter((e) => {
          const el = e as HTMLInputElement;
          if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.title || el.closest('label')) return false;
          if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
          return true;
        }).map((e) => `${e.tagName.toLowerCase()}[${(e as HTMLInputElement).type || ''}] placeholder="${(e as HTMLInputElement).placeholder?.slice(0, 25) ?? ''}"`);
        const noAlt = [...document.images].filter(vis).filter((i) => !i.hasAttribute('alt')).length;
        // Where the design is saved stays in sight, and every workspace tab can be reached (on screen, or by scrolling the bar)
        const st = document.querySelector('.save-status')?.getBoundingClientRect();
        const saveHidden = !st || st.width === 0 || st.right > window.innerWidth + 1 || st.bottom < 0 || st.top > window.innerHeight ? 1 : 0;
        const bar = document.querySelector('[role=tablist][aria-label=Workspace]') as HTMLElement | null;
        const tabsCut = bar && bar.scrollWidth > bar.clientWidth + 1 && !/auto|scroll/.test(getComputedStyle(bar).overflowX) ? 1 : 0;
        return { overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth), small, unnamed, unlabelled, noAlt, saveHidden, tabsCut };
      });
      out.push({ tab: name.trim(), size: sz.name, ...r, errors: [...errors] });
    }
    await ctx.close();
  }
  await browser.close();
  const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
  console.log(`${pad('tab', 22)}${pad('size', 16)}overflow  small  unnamed  unlabelled  no-alt  save-hidden  tabs-cut  errors`);
  for (const f of out) console.log(`${pad(f.tab, 22)}${pad(f.size, 16)}${pad(String(f.overflow), 10)}${pad(String(f.small.length), 7)}${pad(String(f.unnamed.length), 9)}${pad(String(f.unlabelled.length), 12)}${pad(String(f.noAlt), 8)}${pad(String(f.saveHidden), 13)}${pad(String(f.tabsCut), 10)}${f.errors.length}`);
  if (process.env.REPORT) writeFileSync(process.env.REPORT, JSON.stringify(out, null, 1));
  const total = out.reduce((n, f) => n + (f.overflow > 0 ? 1 : 0) + f.small.length + f.unnamed.length + f.unlabelled.length + f.noAlt + f.saveHidden + f.tabsCut + f.errors.length, 0);
  console.log(total ? `${total} usability findings across ${out.length} tab views` : `No usability findings across ${out.length} tab views`);
  if (process.env.STRICT && total) process.exit(1);
})();
