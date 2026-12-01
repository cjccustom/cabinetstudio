// Manufacturing cost reconciliation (work package 6.3: CS-605, CS-613). Each case states its expected outcome
// here, worked out from the inputs, not from the code under test:
//   every dollar of the quote engine's cost in exactly one category (the parts add up to it, nothing twice);
//   unpriced items make the costs and every profit figure incomplete, said, with the known subtotal;
//   customer-supplied, left out, no cost (with a reason) and allowances told apart from unknown prices;
//   subcontracted finishing, bought and shop-built drawer boxes, labor cost against the bill rate, overhead,
//   mixed cabinetry and furniture, the ledger; and the selling estimates and signed agreements unchanged.
// Fictional data only.   npm run check:costs
import { reconcile } from '../src/model/costReconciliation';
import { jobLedger } from '../src/model/ledger';
import { lineKey, priceQuote, quoteOf } from '../src/model/quote';
import { caseEstimate, newCase, type CasePiece } from '../src/model/casePiece';
import { engineerCase } from '../src/model/pieceEngineering';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { multiRoom } from './review/samples';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const c2 = (v: number) => Math.round(v * 100) / 100;
const base = normalize(sampleProject());
const withCase = (p: Project, c: CasePiece): Project => ({ ...p, cases: [...(p.cases ?? []), c] } as Project);
const dresser: CasePiece = { ...newCase('dresser'), id: 'case-x', name: 'Dresser', grade: 'solid', species: 'Walnut', finish: 'oil' };
const plyPrice = (p: Project): Project => ({ ...p, sheetPrices: { ...p.sheetPrices, '3/4" paint-grade birch plywood': 85 } } as Project);
const cat = (R: ReturnType<typeof reconcile>, id: string) => c2(R.categories.find((c) => c.id === id)!.amount);
const statusOfLine = (R: ReturnType<typeof reconcile>, re: RegExp) => R.items.find((x) => re.test(x.label))?.status;

// ---------- Every dollar once: the categories add up to the quote engine's own cost ----------
{
  for (const [name, p] of [['sample cabinetry job', base], ['mixed cabinetry and furniture (multi-room + a dresser)', plyPrice(withCase(normalize(multiRoom()), dresser))]] as [string, Project][]) {
    const R = reconcile(p), r = priceQuote(p);
    eq(`${name}: the categories add up to the quote's cost to the cent`, c2(R.categories.reduce((t, c) => t + c.amount, 0)), c2(r.cost));
    eq(`…the direct cost is that cost`, `${R.ties.matchesQuote} ${c2(R.directCost)}`, `true ${c2(r.cost)}`);
    // Materials: each line once (count of material items = count of quote lines); tax = rate × their total
    eq('…each material line once', R.items.filter((x) => !['tax', 'shopLabor', 'installLabor', 'delivery', 'finishing', 'electrical'].includes(x.category) || r.materials.some((m) => m.label === x.label)).filter((x) => r.materials.some((m) => m.label === x.label)).length, r.materials.length);
    eq('…purchase tax is the rate on every material line', cat(R, 'tax'), c2(r.materials.reduce((t, m) => t + m.cost, 0) * p.settings.purchaseTax));
    eq('…labor: every hour once, at the labor cost', c2(cat(R, 'shopLabor') + cat(R, 'installLabor') + cat(R, 'delivery')), c2((r.shopHours + r.installHours) * quoteOf(p).laborCost));
    eq('…the selling price is the quote’s, gross profit the price less the direct cost', `${R.price === r.total} ${c2(R.grossProfit)}`, `true ${c2(r.total - r.cost)}`);
  }
}

// ---------- CS-613: unpriced items never look complete ----------
{
  // A paint-grade dresser with no plywood price: the plywood line has $45 (its 1/4" back) but no sheet price: partly priced
  const p = withCase(base, newCase('dresser'));
  const R = reconcile(p);
  eq('CS-613 an unpriced sheet: the reconciliation is incomplete, naming it', `${R.complete} ${R.incomplete.map((x) => x.label).join(';')}`, 'false Dresser: Plywood (paint-grade birch plywood)');
  eq('…the line is "partly priced" (the back has a price, the sheets don’t)', statusOfLine(R, /Plywood/), 'partial');
  eq('…and says the totals are known subtotals and the profits at most', /known subtotal, and the gross profit and profit after overhead are at most/.test(R.caveat), true);
  const L = jobLedger({ p, purchases: [], expenses: [], hours: 0, revenue: { contract: 10000, changes: 0, received: 0, source: 'portal' } });
  eq('…the job-cost ledger: estimate incomplete, said in what’s missing', `${L.estimateComplete} ${L.missing.some((m) => /without a price .*at most what's shown/.test(m))}`, 'false true');
  eq('…the furniture engineering cost too', engineerCase(newCase('dresser'), p).cost.complete, false);
  // With the price entered: complete
  const priced = reconcile(plyPrice(p));
  eq('…price the sheet and it’s complete', `${priced.complete} ${priced.caveat}`, 'true ');
  // A $0 line with no reason isn't free: a cost override of 0 on a priced line
  const zero = { ...plyPrice(p), quote: { ...plyPrice(p).quote, costOverrides: { [lineKey({ group: 'furniture', label: 'Dresser: Glue, fasteners, abrasives' })]: 0 } } } as Project;
  eq('CS-613 a $0 line with no reason is unknown, not free', `${statusOfLine(reconcile(zero), /Glue, fasteners/)} ${reconcile(zero).complete}`, 'unknown false');
  // Told apart: customer supplies it, no cost (with a reason), left out on purpose, an allowance
  const key = lineKey({ group: 'furniture', label: 'Dresser: Plywood (paint-grade birch plywood)' });
  const cust = reconcile({ ...p, quote: { ...p.quote, customerSupplied: { [key]: 'The client’s own plywood' } } } as Project);
  eq('CS-613 customer-supplied: $0, said, and complete', `${statusOfLine(cust, /Plywood/)} ${cust.items.find((x) => /Plywood/.test(x.label))!.amount} ${cust.complete}`, 'customer 0 true');
  const free = reconcile({ ...p, quote: { ...p.quote, noCostLines: { [key]: 'Offcuts on hand' } } } as Project);
  eq('CS-613 no cost with a reason: $0, said, and complete', `${statusOfLine(free, /Plywood/)} ${free.items.find((x) => /Plywood/.test(x.label))!.note} ${free.complete}`, 'noCost Offcuts on hand true');
  const out = reconcile({ ...p, quote: { ...p.quote, excludedLines: { [key]: 'By the client’s contractor' } } } as Project);
  eq('CS-613 left out on purpose: said, and complete', `${statusOfLine(out, /Plywood/)} ${out.complete}`, 'excluded true');
  eq('CS-613 an allowance is an allowance (the knobs)', statusOfLine(priced, /Knobs \(allowance\)/), 'allowance');
  eq('…customer-supplied lowers the price only as an exclusion does (the line at $0)', priceQuote({ ...p, quote: { ...p.quote, customerSupplied: { [key]: 'x' } } } as Project).total, priceQuote({ ...p, quote: { ...p.quote, excludedLines: { [key]: 'x' } } } as Project).total);
}

// ---------- Subcontracted finishing ----------
{
  // Cabinetry: the finisher in finishing at her cost to the shop (not the customer's line), never in consumables
  const R = reconcile(base), r = priceQuote(base), q = quoteOf(base);
  const finisher = R.items.find((x) => x.label === 'Finisher');
  void q;
  eq('finishing: the cabinetry finisher in subcontract finishing, at no more than the customer’s painting line', finisher ? `${finisher.category} ${c2(finisher.amount) <= c2(r.painter)}` : 'none', 'finishing true');
  // An allowance with a 25% markup on it: her cost is the line less the markup (line ÷ 1.25)
  const allow = { ...base, quote: { ...base.quote, paintMode: 'allowance', painterMarkup: 0.25, paintAllowance: 2000 } } as Project;
  const Ra = reconcile(allow), ra = priceQuote(allow);
  eq('…an allowance with a 25% markup: her cost is the line ÷ 1.25, said as an allowance', `${c2(Ra.items.find((x) => x.label === 'Finisher')!.amount)} ${Ra.items.find((x) => x.label === 'Finisher')!.status}`, `${c2(ra.painter / 1.25)} allowance`);
  eq('…a $2,000 allowance: the line $2,000, her cost $1,600', `${c2(ra.painter)} ${c2(Ra.items.find((x) => x.label === 'Finisher')!.amount)}`, '2000 1600');
  // Furniture finished by others: its "Finishing (by others)" line in finishing, at the finisher's price, once
  const byOthers = plyPrice(withCase(base, { ...newCase('nightstand'), id: 'n1', name: 'Nightstand', finish: 'painter', finishPrice: 300 }));
  const Rb = reconcile(byOthers);
  const line = Rb.items.find((x) => /Finishing \(by others\)/.test(x.label))!;
  eq('finishing: a furniture piece finished by others is subcontract finishing, $300, once', `${line.category} ${line.amount} ${Rb.items.filter((x) => /Finishing \(by others\)/.test(x.label)).length}`, 'finishing 300 1');
  eq('…and still adds up', Rb.ties.matchesQuote, true);
}

// ---------- Drawer boxes: bought and shop-built ----------
{
  const p = plyPrice(base);
  const bought = engineerCase(dresser, p), shop = engineerCase({ ...dresser, drawerJoinery: 'rabbet-pinned' }, p);
  eq('drawer boxes bought: an Eagle line in the engineering cost', bought.cost.lines.some((l) => /Eagle dovetail, purchased/.test(l.label)), true);
  eq('…shop-built: no bought boxes; their stock in the lumber (maple)', `${shop.cost.lines.some((l) => /purchased/.test(l.label))} ${shop.cost.lines.some((l) => /^Maple lumber/.test(l.label))}`, 'false true');
  // The selling estimate is the standards': the same either way (it prices boxes from Eagle by the fronts)
  eq('…the selling estimate is the same either way', JSON.stringify(caseEstimate({ ...dresser, drawerJoinery: 'rabbet-pinned' }, p)), JSON.stringify(caseEstimate(dresser, p)));
  const R = reconcile(withCase(p, dresser));
  eq('…in the reconciliation, the standards’ drawer boxes are hardware and purchased components', R.items.find((x) => /Drawer boxes/.test(x.label))!.category, 'hardware');
  eq('…and the furniture comparison sets the takeoff beside the standards, without changing the price', `${R.furniture.length} ${R.price === priceQuote(withCase(p, dresser)).total}`, '1 true');
}

// ---------- Labor cost against the bill rate; overhead ----------
{
  const q = quoteOf(base), r = priceQuote(base);
  const hours = r.shopHours + r.installHours;
  const R = reconcile(base, { directLaborRate: q.laborCost, overheadPerHour: null });
  eq('labor: costed at the labor cost, the bill rate shown apart', `${c2(R.billing.atCost)} ${c2(R.billing.billed)}`, `${c2(hours * q.laborCost)} ${c2(hours * q.billRate)}`);
  eq('…overhead not set: none allocated, and said', `${R.overhead.amount} ${R.overhead.set} ${/No overhead rate set/.test(R.overhead.basis)}`, '0 false true');
  eq('…and no profit after overhead at all (CS-626), not the gross profit again; 0 entered on purpose is a rate', `${R.profitAfterOverhead} ${R.marginAfterOverhead} ${reconcile(base, { directLaborRate: q.laborCost, overheadPerHour: 0, overheadConfirmed: true }).profitAfterOverhead === R.grossProfit} ${reconcile(base, { directLaborRate: q.laborCost, overheadPerHour: 0 }).profitAfterOverhead}`, 'null null true null');
  // Overhead at $20/h: hours × 20, off the gross profit only, never in the direct cost
  const O = reconcile(base, { directLaborRate: q.laborCost, overheadPerHour: 20 });
  eq('overhead: every labor hour at the rate', c2(O.overhead.amount), c2(hours * 20));
  eq('…not in the direct cost; off the gross profit', `${c2(O.directCost) === c2(R.directCost)} ${c2(O.profitAfterOverhead)}`, `true ${c2(R.grossProfit - hours * 20)}`);
  // The ledger at the same rates: estimate = direct cost + overhead
  const L = jobLedger({ p: base, purchases: [], expenses: [], hours: 0, revenue: { contract: r.total, changes: 0, received: 0, source: 'portal' }, costs: { directLaborRate: q.laborCost, overheadPerHour: 20 } });
  eq('…the job-cost ledger’s estimate is the direct cost plus overhead', c2(L.est.total), c2(O.directCost + O.overhead.amount));
  eq('…its estimated profit is the profit after overhead', c2(L.profit.estimated), c2(O.profitAfterOverhead));
  // A direct labor rate unlike the quote's labor cost: the ledger costs labor at its own rate; the reconciliation says it ties at the difference
  const L2 = reconcile(base, { directLaborRate: q.laborCost + 10, overheadPerHour: 0 });
  eq('…a different direct labor rate still ties (at the difference in rate)', L2.ties.matchesLedger, true);
}

// ---------- The selling estimates and signed agreements unchanged ----------
{
  const signed = { ...base, portal: { jobId: 'x', status: { signed: { at: 1, name: 'Ann Example', total: 12345, deposit: 3700 } } } } as unknown as Project;
  const before = JSON.stringify(signed), price = priceQuote(signed).total;
  const R = reconcile(signed);
  eq('reconciling changes nothing: the project, its price, its signed agreement', `${JSON.stringify(signed) === before} ${R.price === price} ${signed.portal!.status!.signed!.total}`, 'true true 12345');
}

console.log(`check:costs ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
