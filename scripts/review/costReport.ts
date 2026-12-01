// The cost reconciliation as a readable report (work package 6.3): every item with its category, price
// status and basis, each total with what it includes, the ties to the quote engine and the ledger, and the
// furniture comparison. For the benchmarks; nothing here is a price to a customer.
import type { Reconciliation } from '../../src/model/costReconciliation';

const $ = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const statusWord: Record<string, string> = { known: 'known', estimate: 'estimate', allowance: 'allowance', customer: 'customer supplies', excluded: 'left out', noCost: 'no cost', partial: 'PARTLY PRICED', unknown: 'UNKNOWN' };

export function reconciliationMd(name: string, R: Reconciliation): string {
  const cats = R.categories.filter((c) => c.items);
  return `# ${name}: cost reconciliation

${R.complete ? '**Complete:** every item has a price.' : `**INCOMPLETE.** ${R.caveat}\n\nUnpriced: ${R.incomplete.map((x) => `${x.label} (${x.note})`).join('; ')}.`}

## Summary

| | Amount | Includes |
|---|---:|---|
${cats.map((c) => `| ${c.label}${c.incomplete ? ` (${c.incomplete} unpriced)` : ''} | ${$(c.amount)} | ${c.includes} |`).join('\n')}
| **Total estimated direct project cost${R.complete ? '' : ' (known subtotal)'}** | **${$(R.directCost)}** | ${R.definitions.directCost} |
| Allocated overhead | ${$(R.overhead.amount)} | ${R.overhead.basis}. ${R.definitions.overhead} |
| **Customer selling price** | **${$(R.price)}** | ${R.definitions.price} |
| Estimated gross profit${R.complete ? '' : ' (at most)'} | ${$(R.grossProfit)} (${pct(R.grossMargin)}) | ${R.definitions.grossProfit} |
| Estimated profit after allocated overhead${R.complete ? '' : ' (at most)'} | ${R.profitAfterOverhead == null ? 'Not available: no overhead rate set' : `${$(R.profitAfterOverhead)} (${pct(R.marginAfterOverhead ?? 0)})`} | ${R.definitions.profitAfterOverhead} |

**Ties:**
- **Quote engine:** the direct cost is the quote engine's own cost (\`estimate.json\` manufacturingCost ${$(R.ties.quoteCost)}): ${R.ties.matchesQuote ? 'it matches' : 'it DOES NOT match'}.
- **Job-cost ledger:** its estimate at the same rates (${$(R.ties.ledgerEstimate)}, direct cost plus overhead) ${R.ties.matchesLedger ? 'matches' : 'DOES NOT match'}.
- **Labor:** ${R.billing.hours.toFixed(2)} h at the labor cost of $${R.billing.laborCost}/h is ${$(R.billing.atCost)}. At the bill rate of $${R.billing.billRate}/h it would be ${$(R.billing.billed)}; that's what method B prices labor at, not a cost.

## Items

| Category | Item | Status | Amount | Basis |
|---|---|---|---:|---|
${R.items.map((x) => `| ${R.categories.find((c) => c.id === x.category)!.label} | ${x.label} | ${statusWord[x.status]}${x.note ? `: ${x.note}` : ''} | ${$(x.amount)} | ${x.basis.replace(/\|/g, '/')} |`).join('\n')}
${R.furniture.length ? `
## Furniture: the standards beside the engineering takeoff

| Piece | Standards: materials with tax | Standards: hours (labor) | Standards total | Engineering: materials with tax | Engineering: hours (labor) | Engineering total | Difference |
|---|---:|---:|---:|---:|---:|---:|---:|
${R.furniture.map((f) => `| ${f.piece} | ${$(f.standards.materials)} | ${f.standards.hours.toFixed(2)} (${$(f.standards.labor)}) | ${$(f.standards.total)} | ${$(f.engineering.materials)}${f.engineering.complete ? '' : ' (incomplete)'} | ${f.engineering.hours.toFixed(1)} (${$(f.engineering.labor)}) | ${$(f.engineering.total)} | ${$(f.difference)} |`).join('\n')}

${R.furniture[0].scope} ${R.definitions.furniture}${R.furniture.some((f) => !f.engineering.complete) ? `\n\nEngineering unpriced: ${R.furniture.flatMap((f) => f.engineering.unknown.map((u) => `${f.piece}: ${u}`)).join('; ')}.` : ''}
` : ''}`;
}
