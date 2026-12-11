// 7B: a browser smoke check of the Bank rules screen in the built app (dist-preview), fictional data only:
// open a statement CSV, make a rule from an uncovered line, see the coverage change, export the worksheet,
// survive a reload, no request carrying any of it, delete.
//   npm run build:preview && npm run check:browser-bankrules
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileMenu, goTo } from './nav';
import { committed, ORIGIN, serveBuild } from './persist';

const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const dir = resolve('node_modules/.cache/bankrules');
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/statement.csv`, 'Posted Date,Description,Debit,Credit\n10/01/2026,DEMO FUEL #1234 ANYTOWN XY,45.10,\n10/02/2026,DEMO FUEL #77 OTHERTOWN XY,61.00,\n10/03/2026,CUSTOMER DEPOSIT,,1200.00\n10/04/2026,MYSTERY VENDOR,12.00,\n');
const KEY = 'cabinet-studio.bank-rules.private.v1';

const b = await chromium.launch();
// W8 (CS-658): served over http, and reloaded only once the rule is committed (read from a second page)
const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 }, serviceWorkers: 'block' });
const appUrl = await serveBuild(ctx);
const page = await ctx.newPage();
const sent: string[] = [];
page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url()) && !r.url().startsWith(ORIGIN)) sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`); });
page.on('dialog', (d) => void d.accept());
await page.addInitScript(() => { try { localStorage.setItem('cabinet-studio.biz.part.v1', 'bankrules'); } catch { /* */ } });
await page.goto(`${appUrl}?graphics=2d`);
await goTo(page, 'biz', 0);
const file = page.getByLabel('Bank statement CSV');
eq('the file waits until the account is named', await file.isDisabled(), true);
await page.getByLabel('Bank or card account the file is from').fill('Example Card');
await file.setInputFiles(`${dir}/statement.csv`);
await page.getByText('4 lines read, 4 new').waitFor();
eq('coverage before any rule: 0 of 3 money-out lines', await page.getByText(/0 of 3/).count(), 1);
await page.getByRole('button', { name: 'Make a rule' }).first().click();
eq('the rule’s merchant text comes from the description, store number taken out', await page.getByLabel('Rule merchant text').inputValue(), 'DEMO FUEL ANYTOWN');
await page.getByLabel('Rule merchant text').fill('DEMO FUEL');
await page.getByLabel('Rule account').fill('Vehicle: Fuel');
await page.getByRole('button', { name: 'Add the rule' }).click();
await page.getByText(/Rule added/).waitFor();
eq('coverage after the rule: both fuel lines caught', await page.getByText(/2 of 3/).count(), 1);
eq('ready for QuickBooks: one rule', await page.getByText(/1 rule ready/).count(), 1);
await page.screenshot({ path: resolve('docs/development/evidence/7B/bank-rules-smoke.png') });
const ruleCommitted = await committed(ctx, KEY, (v) => !!v && v.includes('DEMO FUEL'));
eq('the rule reached this browser’s storage before the reload', ruleCommitted.ok, true);
await page.reload();
await goTo(page, 'biz', 0);
await page.getByText(/2 of 3/).waitFor();
eq('after a reload the rule and lines are still here, from this computer', !!(await page.evaluate((k) => localStorage.getItem(k), KEY)), true);
eq('no request carried any of it', sent.filter((s) => /DEMO FUEL|MYSTERY|Vehicle/i.test(s)).length, 0);
await page.getByRole('button', { name: 'Delete from this computer' }).click();
eq('delete: gone', await page.evaluate((k) => localStorage.getItem(k), KEY), null);
await b.close();
console.log(failed ? `${failed} of ${failed + passed} browser bank rules checks FAILED` : `All ${passed} browser bank rules checks passed`);
if (failed) process.exit(1);
