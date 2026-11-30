// 6.6c-A evidence: the two fictional fixtures' cabinet drawing and front elevation sheets, as a sample
// PDF and PNGs, printed through the app's own document (setDocument) on tabloid.
//   esbuild … && node out.mjs <outdir>
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { drawingsOf, setDocument, shopSet } from '../../src/drawings/sheets';
import { fixture } from '../check-shop-drawing';

const out = process.argv[2];
const sheets = (['inset', 'frameless'] as const).flatMap((k) => {
  const p = fixture(k);
  const all = shopSet(p, drawingsOf(p));
  const i = all.findIndex((x) => / front elevation$/.test(x.title));
  return [all[i - 1], all[i]];
});
const doc = setDocument('Fictional cabinet shop drawings (6.6c-A)', sheets, 'tabloid');
const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
const b = await chromium.launch();
const pg = await b.newPage({ deviceScaleFactor: 2, viewport: { width: 1700, height: 1200 } });
await pg.setContent(doc);
await pg.pdf({ path: `${out}/sample-shop-drawings.pdf`, width: '17in', height: '11in', printBackground: true });
const pages = pg.locator('.page');
const names = ['inset-faceframe-sheet1', 'inset-faceframe-front-elevation', 'frameless-overlay-sheet1', 'frameless-overlay-front-elevation'];
for (let i = 0; i < names.length; i++) await pages.nth(i).screenshot({ path: `${out}/${names[i]}.png` });
await b.close();
console.log(sheets.map((s) => `${s.number} ${s.title}`).join('\n'));
