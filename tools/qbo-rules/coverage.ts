// CS-644: how far a QuickBooks bank-rule workbook reaches into the pending bank lines, in QuickBooks' own
// rule order, before anything is imported. Read-only and offline: it changes nothing anywhere.
//
//   npx esbuild tools/qbo-rules/coverage.ts --bundle --platform=node --format=esm --outfile=<private>/coverage.mjs
//   node <private>/coverage.mjs --rules <rows.json> --csv "<statement.csv>=<account name>" [--csv ...]
//        [--year 2026] [--posted <posted.json>] --out <private folder>
//
// rows.json: the workbook's cells (make_xls.py dump). posted.json (optional): lines already posted in
// QuickBooks, as the read connector's expense_transactions output ({items:[{date, amount}]}) or [{date, amount}];
// a bank line with the same amount within 5 days of a posted one is set aside as probably posted.
// Holds no data. The inputs and the report are the owner's private files: keep them out of the repository.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseBankCsv, merchantKey } from '../../src/model/bankFeed';
import { category, lineCoverage, parseSheet } from '../../src/model/qboRuleSheet';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const many = (k: string) => args.flatMap((a, i) => (a === k && args[i + 1] ? [args[i + 1]] : []));
const rulesFile = opt('--rules'), out = opt('--out'), year = opt('--year'), postedFile = opt('--posted');
if (!rulesFile || !out || !many('--csv').length) { console.error('Usage: --rules rows.json --csv "file.csv=Account" [--year 2026] [--posted posted.json] --out folder'); process.exit(2); }

const rules = parseSheet(JSON.parse(readFileSync(rulesFile, 'utf8')));
const lines = many('--csv').flatMap((spec) => {
  const k = spec.lastIndexOf('=');
  const [file, account] = k > 0 ? [spec.slice(0, k), spec.slice(k + 1)] : [spec, ''];
  const r = parseBankCsv(readFileSync(file, 'utf8'), account);
  if (r.problems.length) console.log(`${account}: ${r.problems.length} row(s) left out (bad date, description or amount); see the report.`);
  r.problems.forEach((p) => console.log(`  ${p}`));
  return r.lines;
}).filter((l) => !year || l.date.startsWith(year));

// Probably posted already: same amount within 5 days, one bank line per posted item
const posted: { date: string; amount: number; used?: boolean }[] = postedFile ? (() => { const j = JSON.parse(readFileSync(postedFile, 'utf8')); return (Array.isArray(j) ? j : j.items ?? []).map((x: { date: string; amount: number }) => ({ date: String(x.date), amount: Math.abs(Number(x.amount)) })); })() : [];
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const isPosted = (l: { date: string; amount: number }) => { const p = posted.find((x) => !x.used && Math.round(x.amount * 100) === Math.round(Math.abs(l.amount) * 100) && days(x.date, l.date) <= 5); if (p) p.used = true; return !!p; };

const rows = lines.map((l) => ({ l, posted: isPosted(l), cov: lineCoverage(rules, l) }));
const pending = rows.filter((r) => !r.posted);
const sum = (rs: typeof rows) => Math.round(rs.reduce((t, r) => t + Math.abs(r.l.amount), 0) * 100) / 100;
const by = (s: string) => pending.filter((r) => r.cov.status === s);
console.log(`Rules: ${rules.length}. Bank lines${year ? ` in ${year}` : ''}: ${lines.length}; probably posted already: ${rows.length - pending.length}; pending: ${pending.length} ($${sum(pending)}).`);
console.log(`  a rule takes it for certain: ${by('rule').length} ($${sum(by('rule'))})`);
console.log(`  uncertain (letter case, older code, any-rule direction): ${by('uncertain').length} ($${sum(by('uncertain'))})`);
console.log(`  no rule: ${by('none').length} ($${sum(by('none'))})`);
console.log('  Bank-account limits are not in the workbook: a rule limited to one account in QuickBooks may not apply to lines from another.');

const ruleCount = new Map<number, number>();
for (const r of by('rule')) ruleCount.set(r.cov.rule!, (ruleCount.get(r.cov.rule!) ?? 0) + 1);
const groups = new Map<string, { n: number; total: number; out: number; account: Set<string> }>();
for (const r of by('none')) { const k = merchantKey(r.l.description) || r.l.description; const g = groups.get(k) ?? { n: 0, total: 0, out: 0, account: new Set() }; g.n++; g.total += Math.abs(r.l.amount); if (r.l.amount < 0) g.out++; g.account.add(r.l.account); groups.set(k, g); }

const q = (s: unknown) => `"${String(s).replace(/"/g, '""')}"`;
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/coverage-lines.csv`, ['Date,Account,Description,Amount,Probably posted,Status,Rule,Rule name,Category,Candidates', ...rows.map((r) => [r.l.date, q(r.l.account), q(r.l.description), r.l.amount, r.posted ? 'yes' : '', r.posted ? '' : r.cov.status, r.cov.rule ?? '', r.cov.rule ? q(rules[r.cov.rule - 1].name) : '', r.cov.rule ? q(category(rules[r.cov.rule - 1])) : '', (r.cov.candidates ?? []).join(' ')].join(','))].join('\n'));
writeFileSync(`${out}/coverage-rules.csv`, ['Rule,Name,Category,Pending lines taken', ...rules.map((r, i) => [i + 1, q(r.name), q(category(r)), ruleCount.get(i + 1) ?? 0].join(','))].join('\n'));
writeFileSync(`${out}/uncovered-merchants.csv`, ['Merchant,Lines,Money out lines,Total,Accounts', ...[...groups.entries()].sort((a, b) => b[1].n - a[1].n || b[1].total - a[1].total).map(([k, g]) => [q(k), g.n, g.out, Math.round(g.total * 100) / 100, q([...g.account].join('; '))].join(','))].join('\n'));
console.log(`Report: coverage-lines.csv, coverage-rules.csv, uncovered-merchants.csv in ${out}`);
