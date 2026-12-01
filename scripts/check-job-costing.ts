// CS-623 to CS-626 on synthetic jobs (the sample kitchen, fictional purchases, bills and hours):
// actual-cost completeness, frozen versus current baselines, structured cost categories, and overhead
// that isn't set up. Selling prices are read, never changed.   npm run check:job-costing
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { priceQuote } from '../src/model/quote';
import { categoryInfo } from '../src/model/costReconciliation';
import { defaultCosts, freezeEstimate, jobLedger, ledgerExport, newExpense, overheadSet, type CostSettings, type Expense } from '../src/model/ledger';
import type { Purchase } from '../src/model/procurement';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const c2 = (v: number | null) => (v == null ? 'null' : v.toFixed(2));

const base = normalize(sampleProject());
const price = priceQuote(base).total;
const rev = { contract: price, changes: 0, received: 0, source: 'portal' as const };
const jk = 'job-synthetic';
const set20: CostSettings = { directLaborRate: 45, overheadPerHour: 20 };
const order = (patch: Partial<Purchase>): Purchase => ({ id: 'po1', jobKey: jk, jobName: 'Synthetic', supplier: 'Example Supply', status: 'ordered', items: [{ key: 'sheet', desc: 'Sheet stock', qty: 4, estCost: 320 }], createdAt: 1, ...patch } as unknown as Purchase);
const paid = (amount: number, patch: Partial<Expense> = {}) => newExpense(jk, { amount, date: '2026-12-01', ...patch });
const L = (a: Partial<Parameters<typeof jobLedger>[0]> = {}) => jobLedger({ p: base, purchases: [], expenses: [], hours: 0, revenue: rev, costs: set20, ...a });

/* ---------- CS-626: overhead not set up ---------- */
{
  const d = defaultCosts(base);
  const none = L({ costs: d });
  eq('CS-626 the default has no overhead rate (not 0)', `${d.overheadPerHour}|${overheadSet(d)}|${none.overheadSet}`, 'null|false|false');
  eq('CS-626 not set: no profit after overhead anywhere (estimated, projected, actual, margins), gross profit still shown', `${none.profit.estimated}|${none.profit.projected}|${none.profit.actual}|${none.margin.estimated}|${c2(none.gross.estimated)}`, `null|null|null|null|${c2(price - none.est.total)}`);
  const zero = L({ costs: { directLaborRate: d.directLaborRate, overheadPerHour: 0 } });
  eq('CS-626 0 entered on purpose is a rate: profit after overhead shown, equal to gross', `${zero.overheadSet}|${c2(zero.profit.estimated)}`, `true|${c2(zero.gross.estimated)}`);
  const s = L({ costs: { directLaborRate: d.directLaborRate, overheadPerHour: 20 } });
  eq('CS-626 a rate set: profit after overhead is gross less the hours at the rate', c2(s.profit.estimated), c2(s.gross.estimated - s.estimate.hours * 20));
  const x = ledgerExport(none, { key: jk });
  eq('CS-626 the export says overhead isn’t set and carries no profit after overhead', `${x.overhead.set}|${x.overhead.ratePerHour}|${x.profitAfterOverhead.estimated}`, 'false|null|null');
}

/* ---------- CS-623: actual-cost completeness ---------- */
{
  const final = { done: true, costingDone: true, hours: 100 };
  const clean = L({ ...final, expenses: [paid(3000, { kind: 'material' }), paid(900, { kind: 'subcontract' })] });
  eq('CS-623 everything recorded and nothing open: final, actual profit = revenue − actual cost', `${clean.complete}|${c2(clean.profit.actual)}|${clean.gaps.filter((g) => g.blocking).length}`, `true|${c2(price - (3000 + 900 + 100 * 45 + 100 * 20))}|0`);
  const withOrder = L({ ...final, purchases: [order({})], expenses: [paid(3000), paid(900, { kind: 'subcontract' })] });
  eq('CS-623 marked complete with an order still open: not final, no actual profit, the gap named', `${withOrder.complete}|${withOrder.profit.actual}|${withOrder.gross.actual}|${withOrder.gaps.find((g) => g.kind === 'openOrders')?.blocking}`, 'false|null|null|true');
  const owedMat = newExpense(jk, { amount: 250, due: '2026-12-20', kind: 'material' }), owedOther = newExpense(jk, { amount: 75, due: '2026-12-20', kind: 'other' });
  const bills = L({ ...final, expenses: [paid(3000), paid(900, { kind: 'subcontract' }), owedMat, owedOther] });
  eq('CS-623 owed material and other bills are committed (before, only subcontractor bills were) and block final', `${c2(bills.committed.materials)}|${c2(bills.committed.other)}|${bills.complete}|${bills.gaps.some((g) => g.kind === 'unpaidBills' && /2 bills/.test(g.text))}`, '250.00|75.00|false|true');
  const pending = L({ ...final, expenses: [paid(3000), paid(900, { kind: 'subcontract' })], pendingHours: 6.5 });
  const running = L({ ...final, expenses: [paid(3000), paid(900, { kind: 'subcontract' })], timerRunning: true });
  eq('CS-623 unconfirmed clock hours, or a clock still running: labor not final, so neither is the profit', `${pending.complete}|${/6\.5 h on the clock aren’t confirmed/.test(pending.missing.join())}|${running.complete}|${running.gaps.some((g) => g.kind === 'timerRunning')}`, 'false|true|false|true');
  const noSub = L({ ...final, expenses: [paid(3000)] });
  eq('CS-623 a warning (no finisher bill on a job estimated with one) stays listed after completion, without blocking it', `${noSub.complete}|${noSub.missing.includes('No finisher or electrician bill recorded')}|${noSub.gaps.find((g) => g.kind === 'noSubs')?.blocking}`, `${noSub.est.subs > 0 ? 'true|true|false' : 'true|false|undefined'}`);
  const open = L({ hours: 10 });
  eq('CS-623 not finished: every blocking gap said, structured', open.gaps.filter((g) => g.blocking).map((g) => g.kind).join(), 'clockOpen,notMarked');
}

/* ---------- CS-624: frozen versus current baseline ---------- */
{
  const cur = L();
  eq('CS-624 nothing frozen: says it compares with the current design, no drift', `${cur.baseline.kind}|${/current design/.test(cur.baseline.label)}|${cur.drift}`, 'current|true|null');
  const sold = freezeEstimate(base, 'signed', Date.UTC(2026, 10, 2));
  const changed: Project = { ...sold, cabinets: sold.cabinets.map((c, i) => (i === 0 ? { ...c, width: c.width + 6 } : c)) };
  const f = jobLedger({ p: changed, purchases: [], expenses: [], hours: 0, revenue: rev, costs: set20 });
  eq('CS-624 frozen at signing: the comparison uses it, says so with its date', `${f.baseline.kind}|${f.baseline.source}|${/signed, 2026-11-02/.test(f.baseline.label)}`, 'frozen|signed|true');
  eq('CS-624 the design changed after: the estimate as sold is kept, the current one separate, the drift shown (not applied)', `${c2(f.est.materials)}|${c2(f.frozen!.materials)}|${f.drift!.price > 0}|${c2(f.drift!.price)}`, `${c2(sold.estimate!.materials)}|${c2(sold.estimate!.materials)}|true|${c2(priceQuote(changed).total - sold.estimate!.price)}`);
  eq('CS-624 freezing again doesn’t move it; the selling price as sold is the sold one', `${freezeEstimate(changed, 'signed').estimate === sold.estimate}|${c2(sold.estimate!.price)}`, `true|${c2(price)}`);
  const x = ledgerExport(f, { key: jk });
  eq('CS-624 the export names the baseline and the drift', `${x.baseline.kind}|${x.drift !== null}`, 'frozen|true');
}

/* ---------- CS-625: structured cost categories ---------- */
{
  const ids = Object.keys(categoryInfo).join();
  const l = L({ costs: set20 });
  const sumEst = l.categories.reduce((t, c) => t + (c.estimated ?? 0), 0);
  eq('CS-625 every reconciliation category, by id, in order', l.categories.map((c) => c.id).join(), ids);
  eq('CS-625 the categories add up to the estimate’s direct cost (labor at the direct rate)', c2(sumEst), c2(l.est.total - l.est.overhead));
  const e1 = paid(400, { category: 'sheet' }), e2 = paid(120, { kind: 'other' }), po = order({ id: 'po2', category: 'hardware' });
  const r = L({ expenses: [e1, e2], purchases: [po], hours: 10 });
  eq('CS-625 a categorized bill and order land in their category; the rest (and clock labor) is unassigned, never guessed', `${c2(r.categories.find((c) => c.id === 'sheet')!.actual)}|${c2(r.categories.find((c) => c.id === 'hardware')!.committed)}|${c2(r.unassigned.actual)}|${c2(r.unassigned.committed)}`, `400.00|320.00|${c2(120 + 10 * 45)}|0.00`);
  const sold = freezeEstimate(base, 'signed', 1);
  const reread = JSON.parse(JSON.stringify(sold)) as Project;
  eq('CS-625 the frozen estimate keeps its categories through saving', JSON.stringify(reread.estimate!.categories) === JSON.stringify(sold.estimate!.categories) && !!sold.estimate!.categories, true);
  const legacy = { ...sold, estimate: { ...sold.estimate!, categories: undefined } } as Project;
  eq('CS-625 an estimate frozen before categories: its category estimates read as not recorded (null), not zero', jobLedger({ p: legacy, purchases: [], expenses: [], hours: 0, revenue: rev, costs: set20 }).categories.every((c) => c.estimated === null), true);
  const x = ledgerExport(r, { key: jk }, Date.UTC(2026, 11, 1));
  eq('CS-625 the export carries category ids and numbers, a schema, and the gaps by kind', `${x.schema}|${x.categories.map((c) => c.id).join() === ids}|${typeof x.categories[0].actual}|${x.gaps.map((g) => g.kind).join()}`, 'cabinet-studio.job-costs/1|true|number|clockOpen,openOrders,notMarked,noSubs');
}

/* ---------- Selling prices untouched ---------- */
eq('the selling price is the quote engine’s, unchanged by any of this', c2(L().estimate.price), c2(priceQuote(base).total));

console.log(failed ? `${failed} of ${failed + passed} job costing checks FAILED` : `All ${passed} job costing checks passed`);
if (failed) process.exit(1);
