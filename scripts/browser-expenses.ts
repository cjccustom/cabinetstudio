// 7A closeout: a small browser smoke check of the expense review in the built app (dist-preview), with
// the fictional fixture only. Start a review, open the file, see the queue, refuse a tampered file with
// the review unchanged, survive a reload, see no request carry the data anywhere, delete it.
//   npm run build:preview && npm run check:browser-expenses
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileMenu, goTo } from './nav';
import { committed, ORIGIN, serveBuild } from './persist';

const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };

const fixture = resolve('docs/development/evidence/7A/fictional-expense-transactions.json');
const dir = resolve('node_modules/.cache/expenses');
mkdirSync(dir, { recursive: true });
const t = JSON.parse(readFileSync(fixture, 'utf8'));
t.total += 10;
writeFileSync(`${dir}/tampered.json`, JSON.stringify(t));
const KEY = 'cabinet-studio.expense-review.private.v1';

const b = await chromium.launch();
// W8 (CS-655): served over http and every reload made only after the write is committed (read from a second page)
const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 }, serviceWorkers: 'block' });
const appUrl = await serveBuild(ctx);
const page = await ctx.newPage();
const sent: string[] = [];
page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url()) && !r.url().startsWith(ORIGIN)) sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`); });
page.on('dialog', (d) => void d.accept());
await page.addInitScript(() => { try { localStorage.setItem('cabinet-studio.biz.part.v1', 'expenses'); } catch { /* */ } });
await page.goto(`${appUrl}?graphics=2d`);
await goTo(page, 'biz', 0);
await page.getByLabel('Company this review is for').fill('Example Co');
await page.getByRole('button', { name: 'Start the review' }).click();
const input = page.getByLabel('Financial connector expense_transactions (JSON)');
eq('the file can’t be opened until it’s confirmed as this company’s', await input.isDisabled(), true);
await page.getByLabel(/The next file is from Example Co/).check();
await input.setInputFiles(fixture);
const rows = page.locator('table.doc-table tbody tr');
await rows.first().waitFor();
eq('the queue: seven uncategorized posted purchases', await rows.count(), 7);
eq('reconciled against the connector', await page.getByText(/agree with what the connector reported/).count(), 1);
eq('the split asks for line review, not one account', await page.getByText('Split across accounts: review each line in QuickBooks').count(), 1);
await page.getByLabel('Account for Purchase:103').selectOption('Job Materials');
await page.getByLabel(/The next file is from Example Co/).check();
await input.setInputFiles(`${dir}/tampered.json`);
await page.getByText('This file wasn’t opened').waitFor();
eq('the company confirmation covers one file: cleared after a refused one too', await page.getByLabel(/The next file is from Example Co/).isChecked(), false);
eq('a tampered file is refused with its reason, the review unchanged', `${await page.getByText(/reported a total of/).count()}|${await rows.count()}`, '1|7');
await page.screenshot({ path: resolve('docs/development/evidence/7A/expense-review-smoke.png'), fullPage: false });
const stored = (await committed(ctx, KEY, (v) => !!v && v.includes('Job Materials'))).ok;
await page.reload();
await goTo(page, 'biz', 0);
await rows.first().waitFor();
eq('after a reload: the review and the decision are still here, from this computer', `${await rows.count()}|${await page.getByLabel('Account for Purchase:103').inputValue()}|${!!stored}`, '7|Job Materials|true');
eq('no request carried the review anywhere', sent.filter((s) => /Example Lumber|Purchase:|expense/i.test(s)).length, 0);
await page.getByRole('button', { name: 'Delete the review from this computer' }).click();
await page.getByText('deleted from this computer').waitFor();
eq('delete: gone from the screen and from storage', `${await rows.count()}|${await page.evaluate((k) => localStorage.getItem(k), KEY)}`, '0|null');
await b.close();
console.log(failed ? `${failed} of ${failed + passed} browser expense checks FAILED` : `All ${passed} browser expense checks passed`);
if (failed) process.exit(1);
