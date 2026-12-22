// Phase 4: alternative pricing, released versus on-screen design, assemblies after single edits,
// materials after a resize; then the business, money, portal, procurement and scheduling records as
// they're added. Sample kitchen and synthetic records only.   npm run check:phase4
import { solidStockPlan } from '../src/model/solidStock';
import { sameSupplier } from '../src/model/solidStockUse';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { addAlt, altTabs, switchAlt } from '../src/model/alternatives';
import { priceQuote, quoteOf } from '../src/model/quote';
import { blocking, designChecks } from '../src/model/validate';
import { releaseStatus } from '../src/model/release';
import { designFingerprint } from '../src/model/revisions';
import { assemblyIssues, detachFromAssembly, lockAssembly, makeAssembly, placeAssembly, resizePlaced } from '../src/model/assembly';
import { fitRun } from '../src/model/arrange';
import { setProp, propById } from '../src/model/cabinetProps';
import { moldingOrder } from '../src/model/moldings';
import { optimizerParts, defaultCutlist } from '../src/model/cutlist';
import type { Project } from '../src/model/types';
import { cashFlow, estimateOf, freezeEstimate, historyReport, jobLedger, laborSuggestions, newExpense, payables, categoryOf, type Ledger } from '../src/model/ledger';
import { jobNumbers } from '../src/shop/fromDesign';
import { backorders, purchaseCost, purchaseIssues, receive, reconcile, requirements } from '../src/model/procurement';
import { receivablesFor, signedSchedule } from '../src/model/receivables';
import type { JobStatus } from '../src/portal';
import { buildDashboard, execStatusOf, logActivity, portalEvents, salesStatusOf, summarize } from '../src/model/dashboard';
import { checkPlan, defaultCapacity, suggestPlan, type PlanJob } from '../src/model/capacity';
import { choose, decisionState, newDecision, pendingDecisions } from '../src/model/decisions';
import { restorePlan, shopBackup, useShop } from '../src/shop/shop';

let failed = 0, passed = 0;
export const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
export const base = () => normalize(sampleProject());

/* ---------- 1.1 Each alternative its own estimating choices ---------- */
{
  const a = base();
  const two = addAlt(a, 'Option B');
  // In B: an allowance for painting, a line's hours set by hand, an extra
  const priceA = priceQuote(a).total;
  const b: Project = { ...two, quote: { ...quoteOf(two), paintMode: 'allowance', paintAllowance: 2500, hourOverrides: { 'cabinets|Build boxes': 1 }, extras: [{ id: 'x', label: 'Bench cushion', hours: 0, amount: 400 }] } };
  const priceB = priceQuote(b).total;
  eq('1.1 B’s estimating choices change its price', priceB !== priceA, true);
  const backToA = switchAlt(b, altTabs(b).find((t) => !t.active)!.id);
  eq('1.1 switching back to A: A’s own price, B’s choices left with B', priceQuote(backToA).total, priceA);
  eq('1.1 ... and A has none of B’s choices', `${quoteOf(backToA).paintMode ?? 'unset'}|${quoteOf(backToA).extras.length}`, `${quoteOf(a).paintMode ?? 'unset'}|${quoteOf(a).extras.length}`);
  const toB = switchAlt(backToA, altTabs(backToA).find((t) => !t.active)!.id);
  eq('1.1 back to B: its choices come back with it', priceQuote(toB).total, priceB);
  eq('1.1 the job’s rates stay shared (labor cost, method)', `${quoteOf(toB).laborCost}|${quoteOf(toB).method}`, `${quoteOf(a).laborCost}|${quoteOf(a).method}`);
  // An alternative made before estimating choices were kept apart takes the job's
  const old = { ...two, alts: two.alts!.map((x) => { const { quote: _q, ...rest } = x; return rest; }) };
  eq('1.1 an older alternative (no choices of its own) takes the job’s', priceQuote(switchAlt(old, altTabs(old).find((t) => !t.active)!.id)).total, priceQuote(two).total);
}

/* ---------- 1.2 The released design is never redirected by switching ---------- */
{
  const a = addAlt(base(), 'Option B');
  const onA = switchAlt(a, altTabs(a).find((t) => !t.active)!.id);
  const released = { ...onA, release: { depositDate: '2026-11-01', depositAmount: 5000, measured: {}, accepted: {}, released: { at: 1, fingerprint: designFingerprint(onA), altId: onA.altId ?? 'alt-1', altName: onA.altName ?? 'Design A' } } };
  eq('1.2 released and on screen: no block for the alternative', blocking(designChecks(released), 'orders').some((c) => /Released for production/.test(c.message)), false);
  const switched = switchAlt(released, altTabs(released).find((t) => !t.active)!.id);
  eq('1.2 another alternative on screen: orders and machine files are held, naming the released one', blocking(designChecks(switched), 'cnc').some((c) => /Released for production: Design A/.test(c.message)), true);
  eq('1.2 ... and release says which is released', releaseStatus(switched).waiting.some((w) => /released alternative \(Design A\)/.test(w)), true);
}

/* ---------- 1.3 Assemblies after single edits; detaching; locking ---------- */
{
  const p = base();
  const proto = p.cabinets.find((c) => c.kind === 'wall')!;
  const mk = (kind: 'pilaster' | 'tall' | 'wall', offset: number, width: number) => ({ ...structuredClone(proto), id: `a-${offset}`, name: 'x', kind, wall: 'back' as const, offset, width });
  const def = makeAssembly([mk('pilaster', 0, 4), mk('wall', 4, 30), mk('wall', 34, 30), mk('pilaster', 64, 4)], 'Upper wall').assembly!;
  const placed = placeAssembly({ ...p, cabinets: [] }, def, 'back', 10).project!;
  const inst = Object.keys(placed.assemblies!)[0];
  eq('1.3 placed as saved: its rules hold', assemblyIssues(placed).length, 0);
  const one = placed.cabinets.filter((c) => c.kind === 'wall')[0];
  const edited = { ...placed, cabinets: placed.cabinets.map((c) => (c.id === one.id ? { ...c, width: 33 } : c)) };
  const iss = assemblyIssues(edited)[0];
  eq('1.3 one cabinet widened by itself: the broken rules are named', !!iss && iss.problems.some((x) => /should be equal/.test(x)) && iss.problems.some((x) => /moved apart/.test(x)), true);
  eq('1.3 ... and the design checks warn', designChecks(edited).some((c) => /Assembly Upper wall/.test(c.message)), true);
  eq('1.3 setting the overall width puts the rules back', assemblyIssues(resizePlaced(edited, inst, 68).project!).length, 0);
  const detached = detachFromAssembly(edited, one.id);
  eq('1.3 detached on purpose: it keeps its edit and leaves the assembly', `${detached.cabinets.find((c) => c.id === one.id)!.width}|${!detached.cabinets.find((c) => c.id === one.id)!.asm}`, '33|true');
  const locked = lockAssembly(placed, inst, true);
  const ids = locked.cabinets.map((c) => c.id);
  eq('1.3 locked: a fitted run leaves its cabinets alone (nothing flexible)', fitRun(locked, ids, 'equal', { from: 10, to: 90 }).problems.length > 0, true);
  eq('1.3 locked: group width edits skip its cabinets', setProp(locked.cabinets, ids, propById('c:width')!, 20).kept.length, ids.length);
  eq('1.3 locked: the assembly’s own overall width still resizes it', !!resizePlaced(locked, inst, 80).project, true);
}

/* ---------- 1.4 Materials follow a resized assembly ---------- */
{
  const p = base();
  const uppers = p.cabinets.filter((c) => c.kind === 'wall' && c.wall === 'back').sort((a, b) => a.offset - b.offset).slice(0, 2).map((c) => ({ ...c, crown: '5715' }));
  const def = makeAssembly(uppers.map((c, i) => ({ ...c, offset: i ? uppers[0].width : 0 })), 'Two uppers').assembly!;
  const job = placeAssembly({ ...p, cabinets: p.cabinets.filter((c) => !uppers.some((u) => u.id === c.id)) }, def, 'back', uppers[0].offset).project!;
  const inst = Object.keys(job.assemblies!)[0];
  const feet = (q: Project) => moldingOrder(q).reduce((t, m) => t + m.inches, 0);
  const area = (q: Project) => optimizerParts(q, q.cutlist ?? defaultCutlist(q)).reduce((t, x) => t + x.length * x.width, 0);
  const wider = resizePlaced(job, inst, def.width + 12).project!;
  eq('1.4 crown and light rail grow with the assembly (at least the 12" added)', feet(wider) - feet(job) >= 12 - 1e-6, true);
  eq('1.4 the sheet parts grow with it', area(wider) > area(job), true);
  eq('1.4 the price follows', priceQuote(wider).total > priceQuote(job).total, true);
}

/* ---------- Group 3: the cost ledger agrees with the quote engine ---------- */
{
  const p = base();
  const modes: [string, Partial<NonNullable<Project['quote']>>][] = [
    ['painter’s quote', { paintMode: 'quote', painter: 3000 }], ['estimate', { paintMode: 'estimate' }], ['allowance', { paintMode: 'allowance', paintAllowance: 2500 }],
    ['no finishing', { paintWhen: 'none', painter: 3000 }], ['electrician and extras', { paintMode: 'quote', painter: 1000, electrician: 800, extras: [{ id: 'x', label: 'Bench', hours: 6, amount: 250 }] }],
  ];
  for (const [name, q] of modes) {
    const job = { ...p, quote: { ...quoteOf(p), ...q } } as Project;
    const e = estimateOf(job);
    const r = priceQuote(job);
    eq(`G3 ${name}: the estimate's parts add up to the quote engine's cost`, Math.abs(e.materials + e.subs + e.extras + e.quoteLabor - r.cost) < 0.01, true);
    eq(`G3 ${name}: the shop job's materials match (no finisher cost left out)`, Math.abs(jobNumbers(job).materials - Math.round(e.materials + e.subs + e.extras)) <= 1, true);
  }
  const est = { ...p, quote: { ...quoteOf(p), paintMode: 'estimate' as const } };
  eq('G3 painting by estimate: its cost is in the shop job (it was left out before)', jobNumbers(est).materials > Math.round(priceQuote(est).materialCost), true);
  // Frozen when sold: later changes don't move it
  const sold = freezeEstimate(p, 'signed', 1);
  const changed = freezeEstimate({ ...sold, cabinets: sold.cabinets.slice(1) }, 'signed', 2);
  eq('G3 the estimate frozen when sold stays as it was', `${changed.estimate!.at}|${changed.estimate!.price}`, `1|${sold.estimate!.price}`);
  // The ledger: committed, actual, no double counting, refunds
  const jk = 'job-1';
  const reqs = requirements(p).map((x, i) => ({ ...x, jobKey: jk, status: (i === 0 ? 'ordered' : i === 1 ? 'received' : 'draft') as 'ordered' | 'received' | 'draft', ...(i === 1 ? { actualCost: 500 } : {}) }));
  const pay = newExpense(jk, { kind: 'material', amount: 480, date: '2026-12-01', purchaseId: reqs[1].id, vendor: reqs[1].supplier });
  const sub = newExpense(jk, { kind: 'subcontract', amount: 2000, date: '2026-12-10', vendor: 'Finisher' });
  const refund = newExpense(jk, { kind: 'material', amount: -60, date: '2026-12-12', vendor: 'Returned hinges' });
  const owed = newExpense(jk, { kind: 'subcontract', amount: 900, due: '2027-01-05', vendor: 'Electrician' });
  const L: Ledger = jobLedger({ p: sold, purchases: reqs, expenses: [pay, sub, refund, owed], hours: 40, revenue: { contract: 30000, changes: 1200, received: 9000, source: 'portal' }, costs: { directLaborRate: 40, overheadPerHour: 15 } });
  eq('G3 a purchase paid by an expense counts once (the expense, not its actual cost too)', L.actual.materials, 480 - 60);
  eq('G3 an ordered purchase is committed until paid', Math.abs(L.committed.materials - purchaseCost(reqs[0]).amount) < 0.01, true);
  eq('G3 drafts aren’t committed', reqs.slice(2).every((x) => x.status === 'draft'), true);
  eq('G3 a bill owed is committed, not actual', `${L.committed.subs}|${L.actual.subs}`, '900|2000');
  eq('G3 labor at the direct rate, overhead apart', `${L.actual.labor}|${L.actual.overhead}`, '1600|600');
  eq('G3 revenue: the contract and approved changes', L.revenue.adjusted, 31200);
  eq('G3 not finished: no actual profit, and it says what’s missing', `${L.profit.actual}|${L.missing.includes('The job isn’t finished on the shop clock')}`, 'null|true');
  const done = jobLedger({ p: sold, purchases: [], expenses: [sub, newExpense(jk, { amount: 5000, date: '2026-12-01' })], hours: 120, revenue: { contract: 30000, changes: 0, received: 30000, source: 'portal' }, costs: { directLaborRate: 40, overheadPerHour: 15 }, done: true, costingDone: true });
  eq('G3 finished and costed: actual profit, margin and per hour', `${done.profit.actual}|${(done.margin.actual! * 100).toFixed(1)}|${done.perHour.profit!.toFixed(2)}`, `${30000 - (5000 + 2000 + 120 * 55)}|${((30000 - 13600) / 300).toFixed(1)}|${((30000 - 13600) / 120).toFixed(2)}`);
  // History and suggestions: suggested only
  const mk = (h: number, est: number) => ({ name: 'j', category: categoryOf(p), ledger: { ...done, estimate: { ...done.estimate, hours: est }, frozen: undefined, actual: { ...done.actual, hours: h } } as Ledger });
  const rows = historyReport([mk(130, 100), mk(125, 100), mk(120, 100)], 'construction');
  eq('G3 history: actual against estimated hours by category', `${rows[0].jobs}|${rows[0].hoursRatio.toFixed(2)}`, '3|1.25');
  const sug = laborSuggestions(rows);
  eq('G3 a suggestion to raise the standards, never applied', `${sug.length}|${sug[0].factor}|${/could be raised/.test(sug[0].text)}`, '1|1.25|true');
  eq('G3 fewer than three jobs: no suggestion', laborSuggestions(historyReport([mk(130, 100), mk(125, 100)], 'construction')).length, 0);
  // Payables and cash flow
  const pays = payables(reqs, [pay, sub, owed], '2026-12-15');
  eq('G3 payables: orders not paid for, bills owed (not the paid order)', `${pays.length}|${pays.some((x) => x.what.startsWith(reqs[1].supplier))}`, '2|false');
  const cf = cashFlow({ received: [{ amount: 9000, on: '2026-11-20' }], expectedIn: [{ amount: 12000, month: '2027-01' }, { amount: 3000, month: 'now' }], paid: [{ amount: 2000, on: '2026-12-10' }], payables: pays }, '2026-12-15');
  eq('G3 cash flow by month: actual and expected kept apart', cf.map((m) => `${m.month}:${m.inActual}/${m.inExpected}/${m.outActual}/${Math.round(m.outCommitted)}`).join(' '), `2026-11:9000/0/0/0 2026-12:0/3000/2000/${Math.round(pays.filter((x) => x.due <= '2026-12-31').reduce((t, x) => t + x.amount, 0))} 2027-01:0/12000/0/${Math.round(pays.filter((x) => x.due >= '2027-01-01').reduce((t, x) => t + x.amount, 0))}`);
}

/* ---------- Group 3: receivables from the signed agreement ---------- */
{
  const p0 = base();
  const signedAt = 1795220683068;
  const p = { ...p0, portal: { jobId: 'syn', published: { '2': { at: 1, fingerprint: 'x', schedule: [{ label: 'Deposit due at agreement', pct: 0.3 }, { label: 'Due at delivery', pct: 0.4 }, { label: 'Final payment due upon completion', pct: 0.3 }] } } } } as Project;
  const st = (over: Partial<JobStatus>): JobStatus => ({ job_id: 'syn', project: 'Synthetic', version: 2, publishedAt: 1, views: 0, signed: { name: 'Test Client', at: signedAt, version: 2, current: true, total: 20000, deposit: 6000 }, cancelDeadline: null, cancelled: null, invoices: [], change_orders: [], adjusted_total: 20000, ...over } as unknown as JobStatus);
  const f = { id: 'f', name: 'Synthetic', path: '/x', stage: 'sold' };
  const lines = (s: JobStatus, proj = p) => receivablesFor(f, proj, s, []).lines;
  eq('G3 the schedule is the one signed, at the signed total', lines(st({})).map((l) => `${l.label}:${l.amount}`).join('|'), 'Deposit due at agreement:6000|Due at delivery:8000|Final payment due upon completion:6000');
  const changedSettings = { ...p, quote: { ...quoteOf(p), payments: [{ id: 'd', label: 'Half up front', pct: 0.5 }] } } as Project;
  eq('G3 changing the design’s payment settings after signing changes nothing owed', lines(st({}), changedSettings).map((l) => l.amount).join(), '6000,8000,6000');
  eq('G3 signed before schedules were kept: the signed deposit and the balance', receivablesFor(f, p0, st({}), []).lines.map((l) => l.amount).join(), '6000,14000');
  const inv = (id: string, kind: string, amount: number, balance: number) => ({ id, kind, number: null, amount, balance, paid: balance === 0, emailed: false, payLink: false, createdAt: signedAt, payments: amount - balance > 0 ? [{ method: 'check', amount: amount - balance, at: signedAt }] : [] });
  const partial = lines(st({ invoices: [inv('1', 'deposit', 6000, 2500)] as never }));
  eq('G3 a partial deposit: part in, invoiced and waiting', `${partial[0].status}|${partial[0].partial}`, 'invoiced|3500');
  const outOfOrder = lines(st({ invoices: [inv('9', 'final', 6000, 0)] as never }));
  eq('G3 the final paid before the deposit: the final line is in, the deposit isn’t', `${outOfOrder[2].status}|${outOfOrder[0].status}`, 'received|upcoming');
  const refunded = lines(st({ invoices: [inv('1', 'deposit', 6000, 1000)] as never }));
  eq('G3 a payment partly refunded (balance back up): only what’s kept counts', refunded[0].partial, 5000);
  const credit = lines(st({ adjusted_total: 19500, change_orders: [{ id: 'c1', number: 1, title: 'Drop a shelf', lines: [], amount: -500, billing: 'now', approved: { name: 'T', at: 1 }, declined: null, voided: null, invoiceId: null }] as never }));
  eq('G3 a credit comes off the final payment, never a line of its own', `${credit.length}|${credit[2].amount}`, '3|5500');
  const extra = lines(st({ change_orders: [{ id: 'c2', number: 2, title: 'Add a bench', lines: [], amount: 1500, billing: 'now', approved: { name: 'T', at: 1 }, declined: null, voided: null, invoiceId: '77' }] as never, invoices: [inv('77', 'change', 1500, 0)] as never }));
  eq('G3 a change order billed now: its own line, paid by its own invoice', `${extra[3].label.startsWith('Change order 2')}|${extra[3].status}|${extra[0].status}`, 'true|received|upcoming');
  const voided = lines(st({ change_orders: [{ id: 'c3', number: 3, title: 'Voided', lines: [], amount: 900, billing: 'now', approved: { name: 'T', at: 1 }, declined: null, voided: 5, invoiceId: null }] as never }));
  eq('G3 a voided change order owes nothing', voided.length, 3);
  const revised = { ...p, portal: { ...p.portal!, published: { ...p.portal!.published, '3': { at: 2, fingerprint: 'y', schedule: [{ label: 'Deposit', pct: 0.5 }, { label: 'Final', pct: 0.5 }] } } } } as Project;
  eq('G3 a revised agreement signed again: its own schedule', lines(st({ signed: { name: 'T', at: 2, version: 3, current: true, total: 21000, deposit: 10500 } as never }), revised).map((l) => l.amount).join(), '10500,10500');
  eq('G3 the schedule helper alone, no deposit known, from what was kept', signedSchedule(p, 2, 10000).map((l) => l.amount).join(), '3000,4000,3000');
}

/* ---------- Group 5: purchase records ---------- */
{
  const p = base();
  const reqs = requirements(p, 1);
  eq('G5 what the design needs, supplier by supplier', ['Eagle Woodworking', 'Woodworker Express', 'Sheet goods', 'Solid lumber'].every((x) => reqs.some((r) => r.supplier === x)), true);
  // Solid lumber is the cutting plan's boards (CS-663): a line per size and length, over every width stocked, matching the plan
  {
    const lum = reqs.find((r) => r.supplier === 'Solid lumber')!;
    const plan = solidStockPlan(p);
    const want = plan.purchase.filter((l) => l.kind !== 'inventory');
    eq('G5 solid lumber: a line per board size and length in the cutting plan', lum.items.length, want.length);
    eq('G5 solid lumber: the board count is the plan\'s (spares included)', lum.items.reduce((t, i) => t + i.qty, 0), plan.totals.purchase.boards);
    eq('G5 solid lumber: counted in boards', lum.items.every((i) => i.unit === 'boards'), true);
    eq('G5 an older job\'s "Face frame lumber" record stands for the solid lumber (no second record)', sameSupplier('Face frame lumber', 'Solid lumber') && !sameSupplier('Sheet goods', 'Solid lumber'), true);
  }
  eq('G5 each record carries the job and the design it came from', reqs.every((r) => r.jobKey && r.fingerprint === designFingerprint(p) && r.status === 'draft'), true);
  const hw = reqs.find((r) => r.supplier === 'Woodworker Express')!;
  const conf = hw.items.map((i, k) => ({ key: i.key, desc: i.desc, qty: k === 0 ? i.qty - 2 : i.qty, cost: i.estCost + 1 }));
  const rec = reconcile(hw.items, [...conf, { desc: 'Something else', qty: 1, cost: 5 }]);
  eq('G5 a confirmation short two, with an extra line: both named', `${rec.problems.some((x) => /confirmed/.test(x))}|${rec.problems.some((x) => /not needed/.test(x))}`, 'true|true');
  const ordered = { ...hw, status: 'ordered' as const, items: hw.items.map((i) => ({ ...i, confirmedQty: i.qty })) };
  const half = receive(ordered, { [hw.items[0].key]: 1 }, '2026-12-20');
  eq('G5 partly received: the rest is on backorder', `${half.status}|${backorders(half).length}`, `partial|${hw.items.length}`);
  const all = receive(ordered, Object.fromEntries(hw.items.map((i) => [i.key, i.qty])), '2026-12-21');
  eq('G5 all received', `${all.status}|${backorders(all).length}`, 'received|0');
  const issues = purchaseIssues([{ ...ordered, expectedOn: '2026-12-01' }, reqs[0]], { [hw.jobKey]: 'changed' }, '2026-12-15');
  eq('G5 issues: an order for an earlier design, overdue, and not ordered yet', `${issues.some((x) => /earlier design/.test(x.text))}|${issues.some((x) => /expected 2026-12-01/.test(x.text))}|${issues.some((x) => /not ordered yet/.test(x.text))}`, 'true|true|true');
}

/* ---------- Group 2: statuses, summaries, history, the dashboard ---------- */
{
  const p = base();
  eq('G2 a design with cabinets and nothing sent: quoting, not started', `${salesStatusOf(p, 'quote')}|${execStatusOf(p, 'quote')}`, 'quoting|not started');
  const signed = { ...p, portal: { jobId: 'syn', status: { version: 2, signed: { name: 'Test Client', at: 5, version: 2, current: true, total: 20000, deposit: 6000 }, cancelled: null, invoices: [], change_orders: [] } } } as unknown as Project;
  eq('G2 signed on the portal: signed, final design until released', `${salesStatusOf(signed, 'sold')}|${execStatusOf(signed, 'sold')}`, 'signed|design');
  eq('G2 the stage folder still decides when it’s in the shop or done', `${execStatusOf(signed, 'progress')}|${execStatusOf(signed, 'completed')}`, 'production|complete');
  eq('G2 set by hand, the status stays put', salesStatusOf({ ...p, salesStatus: 'lost' }, 'quote'), 'lost');
  const sum = summarize({ ...signed, dropbox: { id: 'id:f1', path: '/CJC/Jobs/Sold Jobs/Client, Test', stage: 'sold' } }, 'sold', 9);
  eq('G2 a summary: key, money, hours, what release waits on', `${sum.jobKey}|${sum.soldTotal}|${sum.estHours > 0}|${sum.waiting.length > 0}|${sum.schedule?.length}`, 'id:f1|20000|true|true|2');
  // History: what the portal reports that's new
  const prev = signed.portal!.status!;
  const next = { ...prev, change_orders: [{ id: 'c', number: 1, title: 'Bench', amount: 500, approved: { name: 'Test Client', at: 7 }, declined: null, voided: null }], invoices: [{ id: 'i1', kind: 'deposit', amount: 6000, balance: 0, paid: true, createdAt: 6, payments: [] }], drawing_approvals: [{ version: 3, name: 'Test Client', at: 8 }] } as unknown as JobStatus;
  const ev = portalEvents(prev, next);
  eq('G2 history: change order approved, invoice, payment, drawings approved', ['change', 'invoice', 'payment', 'approval'].every((k) => ev.some((e) => e.kind === k)), true);
  eq('G2 history: nothing new, nothing added', portalEvents(next, next).length, 0);
  eq('G2 history keeps the last 500', Array.from({ length: 520 }).reduce<Project>((q, _, i) => logActivity(q, 'note', `n${i}`, i), p).activity!.length, 500);
  // The dashboard from summaries, the portal list and the calendar
  const proposed = { ...summarize(p, 'quote', 1), jobKey: 'k2', sales: 'proposed' as const, quoteTotal: 15000 };
  const job = { ...sum, shopJobId: 'sj1' };
  const d = buildDashboard({
    summaries: [job, proposed], portalJobs: [{ ...next, job_id: 'syn', project: 'Synthetic', unread: 2, invoices: [{ id: 'i2', kind: 'final', amount: 14000, balance: 14000, paid: false, createdAt: Date.parse('2026-11-01') }] } as unknown as JobStatus],
    appointments: [{ id: 'a', who: 'Test Client', kind: 'install', start: '2026-12-20T13:00:00Z', minutes: 240, remind: [], share: true, updatedAt: 1, folder: { id: 'id:f1', stage: 'sold' } } as never],
    purchaseIssues: [{ jobKey: 'id:f1', text: 'Eagle: not ordered yet' }], todos: [{ jobId: 'sj1', text: 'Order Eagle doors', done: false }],
    shopJobs: [{ id: 'sj1', estHours: 100, status: 'active' }], hoursByJob: { sj1: 30 }, expected: { 'id:f1': { '1': '2026-12-01' } }, today: '2026-12-15',
  });
  eq('G2 pipeline and backlog', `${d.pipeline.count}|${d.pipeline.value}|${d.backlog.count}|${d.backlog.value}`, '1|15000|1|20000');
  eq('G2 labor left: estimate less hours on the clock', d.remainingHours, 70);
  eq('G2 overdue: an invoice open past two weeks, a payment past its expected date', d.overdue.length, 2);
  eq('G2 appointments, purchasing, messages and to-dos all lead back to the job', [d.appointments[0], d.procurement[0], d.unread[0], d.tasks[0]].every((x) => x?.jobKey === 'id:f1'), true);
  eq('G2 readiness: what the signed job is waiting on', d.readiness.length, 1);
}

/* ---------- Group 4 model: decisions ---------- */
{
  const d = { ...newDecision('Door style', ['Shaker', 'Raised panel']), deadline: '2026-12-01', affects: ['purchasing' as const] };
  d.options[1].priceDelta = 600;
  eq('G4 open, then overdue past its deadline', `${decisionState(d, '2026-11-20')}|${decisionState(d, '2026-12-02')}`, 'open|overdue');
  const free = choose(d, d.options[0].id, 'Test Client', 'fp', true);
  eq('G4 a choice with no price change on a signed job: made', `${decisionState(free.decision, '2026-12-02')}|${!!free.changeOrder}`, 'made|false');
  const costly = choose(d, d.options[1].id, 'Test Client', 'fp', true);
  eq('G4 a choice that changes a signed job’s price waits on a change order for it', `${decisionState(costly.decision, '2026-12-02')}|${costly.changeOrder?.amount}`, 'awaiting change order|600');
  eq('G4 once its change order is approved: made', decisionState({ ...costly.decision, changeOrder: { approved: true } }, '2026-12-02'), 'made');
  eq('G4 before signing, a price change is just a choice', decisionState(choose(d, d.options[1].id, 'T', 'fp', false).decision, '2026-12-02'), 'made');
  eq('G4 the choice records the design it was made against', costly.decision.chosen?.fingerprint, 'fp');
  eq('G4 pending: required and not made, soonest first', pendingDecisions([costly.decision, free.decision, { ...newDecision('Paint'), deadline: '2026-11-01' }], '2026-11-15').map((x) => x.title).join(), 'Paint,Door style');
}

/* ---------- Group 5: the plan ---------- */
{
  const job = (over: Partial<PlanJob> = {}): PlanJob => ({ jobKey: 'k', name: 'Synthetic', left: { shop: 60, finish: 0, install: 20 }, signed: true, released: true, installs: [], purchases: [], ...over });
  const cap = { ...defaultCapacity, shopHoursPerWeek: 40, installHoursPerWeek: 24 };
  const plan = suggestPlan(job(), cap, '2027-01-04');
  eq('G5 a suggested plan: shop weeks from its hours, then the install', plan.phases.map((x) => `${x.phase}:${x.start}:${x.weeks}`).join(' '), 'shop:2027-01-04:2 install:2027-01-18:1');
  const ok = checkPlan([job()], { k: plan }, cap, '2026-12-15');
  eq('G5 that plan has nothing wrong', ok.warnings.length, 0);
  eq('G5 load by week within capacity', ok.weeks.map((w) => `${w.week}:${Math.round(w.shop)}/${Math.round(w.install)}`).join(' '), '2027-01-04:30/0 2027-01-11:30/0 2027-01-18:0/20');
  const tight = checkPlan([job(), job({ jobKey: 'k2', name: 'Second' })], { k: plan, k2: { ...plan, jobKey: 'k2' } }, cap, '2026-12-15');
  eq('G5 two jobs in the same weeks: over the shop’s hours', tight.warnings.some((w) => /60 shop hours planned, 40 available/.test(w.text)), true);
  const early = checkPlan([job({ signed: false, released: false })], { k: plan }, cap, '2026-12-15');
  eq('G5 work planned before signing or release: said', `${early.warnings.some((w) => /isn’t signed/.test(w.text))}|${early.warnings.some((w) => /before the design is released/.test(w.text))}`, 'true|true');
  const eagle = requirements(base())[0];
  const late = checkPlan([job({ purchases: [eagle] })], { k: plan }, cap, '2026-12-30');
  eq('G5 Eagle not ordered with 21 days’ lead: order-by date passed, and it can’t be in before the shop starts', `${late.orderBy[0].by}|${late.orderBy[0].late}|${late.warnings.some((w) => /can’t be in before/.test(w.text))}`, '2026-12-14|true|true');
  const promised = checkPlan([job({ installs: ['2027-01-12'] })], { k: plan }, cap, '2026-12-15');
  eq('G5 an install promised before the shop work is done: said, and the appointment isn’t moved', promised.warnings.some((w) => /install promised for 2027-01-12/.test(w.text)), true);
  const away = checkPlan([job({ left: { shop: 40, finish: 10, install: 10 } })], { k: { ...plan, phases: [{ phase: 'shop', start: '2027-01-04', weeks: 1 }, { phase: 'finish', start: '2027-01-11', weeks: 1 }, { phase: 'install', start: '2027-01-18', weeks: 1 }] } }, { ...cap, subsAway: [{ name: 'the finisher', from: '2027-01-12', to: '2027-01-20' }] }, '2026-12-15');
  eq('G5 finishing while the finisher is away: said', away.warnings.some((w) => /while the finisher is away/.test(w.text)), true);
  eq('G5 unplanned hours: said', checkPlan([job()], {}, cap, '2026-12-15').warnings.some((w) => /not planned yet/.test(w.text)), true);
}

/* ---------- Backup covers the new records ---------- */
{
  const p = base();
  const po = requirements(p)[0];
  useShop.setState({ purchases: { [po.id]: po }, expenses: { e1: newExpense('k', { id: 'e1', amount: 5, date: '2026-12-01' }) }, summaries: { k: summarize(p) }, plans: { k: suggestPlan({ jobKey: 'k', name: 'x', left: { shop: 10, finish: 0, install: 5 }, signed: true, released: true, installs: [], purchases: [] }, defaultCapacity, '2027-01-04') }, costs: { directLaborRate: 42, overheadPerHour: 12 }, capacity: { shopHoursPerWeek: 35 } });
  const b = shopBackup(useShop.getState(), 1);
  eq('backup: purchases, expenses, summaries, plans and the cost and capacity settings', ['purchases', 'expenses', 'summaries', 'plans'].every((k) => Object.keys(b.data[k as never] ?? {}).length === 1) && (b.costs as { directLaborRate: number }).directLaborRate === 42 && (b.capacity as { shopHoursPerWeek: number }).shopHoursPerWeek === 35, true);
  useShop.setState({ purchases: {}, expenses: {}, summaries: {}, plans: {} });
  eq('backup: restoring brings them all back', restorePlan(b).filter((x) => ['purchases', 'expenses', 'summaries', 'plans'].includes(x.kind)).length, 4);
}

export function report() {
  console.log(failed ? `${failed} of ${failed + passed} phase 4 checks FAILED` : `All ${passed} phase 4 checks passed`);
  if (failed) process.exit(1);
}
report();
