// CS-631 investigation (6.6b closeout): what today's case-piece material estimate (calculation 1) counts against what the
// construction schedule builds, from independent quantities (the construction's own components, area and board feet
// worked here), and the effect of the proposed correction (calculation 2: each manufactured component once) on material
// cost and the selling price. Fictional pieces; nothing is changed: the default stays 1 until the owner approves.
//   npx esbuild scripts/review/cs631.ts --bundle --platform=node --format=esm --outfile=node_modules/.cache/cs631.mjs && node node_modules/.cache/cs631.mjs
import { normalize } from '../../src/store';
import { sampleProject } from '../../src/model/defaults';
import { newCase, caseParts, caseEstimate, type CasePiece } from '../../src/model/casePiece';
import { caseConstruction } from '../../src/model/pieceConstruction';
import { quoteTotals } from '../../src/model/client';
import type { Project } from '../../src/model/types';
import { newTable, newBench, tableEstimate, type DiningTable } from '../../src/model/furniture';
import { engineer } from '../../src/model/joinery';
import { newMetalBase } from '../../src/model/metalBase';

const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const fixtures: [string, CasePiece][] = [
  ['Paint-grade dresser', { ...newCase('dresser'), grade: 'paint', species: 'Poplar' } as CasePiece],
  ['Stain-grade cherry dresser', { ...newCase('dresser'), grade: 'stain', species: 'Cherry' } as CasePiece],
  ['Stain-grade white oak nightstand', { ...newCase('nightstand'), grade: 'stain', species: 'White oak' } as CasePiece],
  ['Solid walnut sideboard, older (no method chosen)', { ...newCase('sideboard'), grade: 'solid', species: 'Walnut' } as CasePiece],
  ['Solid walnut sideboard, hybrid (visible solid, plywood secondary)', { ...newCase('sideboard'), grade: 'solid', species: 'Walnut', solidMethod: 'hybrid' } as CasePiece],
  ['Solid walnut sideboard, traditional solid wood', { ...newCase('sideboard'), grade: 'solid', species: 'Walnut', solidMethod: 'traditional' } as CasePiece],
];
const base = normalize(sampleProject());
// Prices for the sheets, so both calculations price the same materials (fictional, round numbers)
// Sheet prices under the names the price book and calculation 1 use ("cherry plywood"); calculation 2 reads them through its aliases
const priced: Project = { ...base, sheetPrices: { ...(base.sheetPrices ?? {}), '3/4" paint-grade birch plywood': 70, '3/4" cherry plywood': 140, '3/4" white oak plywood': 150, '3/4" walnut plywood': 180, '1/4" cherry plywood': 70, '1/4" white oak plywood': 75, '1/4" paint-grade birch plywood': 40, '1/4" MDF': 25 } } as Project;
const out: string[] = ['# CS-631: case-piece materials, calculation 1 (today) against the construction schedule, and the proposed calculation 2', '', 'Fictional pieces; sheet prices set to fictional round numbers so both calculations price the same materials. Lumber at the A&M list. Nothing changed: every job stays on calculation 1 until the owner approves 2.', ''];
for (const [name, c] of fixtures) {
  const parts = caseParts(c), k = caseConstruction(c);
  // Independent quantities: today's plywood area counts every 3/4" part that isn't lumber (by name, for a solid piece)
  const lumberNames = c.grade === 'solid' ? ['Case side', 'Adjustable shelf', 'Plinth', 'Drawer front', 'Door'] : [];
  const plyParts = parts.filter((x) => x.thick === 0.75 && x.qty > 0 && !lumberNames.includes(x.name));
  const solidRoles = parts.filter((x) => x.qty > 0 && (x.role === 'top' || x.role === 'leg' || x.role === 'breadboard' || (x.role === 'stretcher' && x.thick !== 0.75) || lumberNames.includes(x.name)));
  const both = plyParts.filter((x) => solidRoles.includes(x));
  const dupArea = both.reduce((s, x) => s + x.qty * x.length * x.width, 0);
  // What the construction builds that today's part list doesn't price at all
  const partNames = new Set(parts.map((x) => x.name));
  const built = k.components.filter((x) => x.qty > 0 && x.stock !== 'purchased');
  const omitted = built.filter((x) => ![...partNames].some((n) => x.name === n || x.name.startsWith(n)) && !/^(Sub-top|Case bottom)$/.test(x.name));
  // Built one way, priced another: a part today's estimate prices as plywood that the construction builds solid (or the reverse)
  const todayStock = (n: string) => (plyParts.some((x) => n === x.name || n.startsWith(x.name)) ? 'sheet' : solidRoles.some((x) => n === x.name || n.startsWith(x.name)) ? 'solid' : null);
  const todayName = (n: string) => (n === 'Sub-top' || n === 'Case bottom' ? 'Case bottom and sub-top' : n);
  const mismatched = [...new Set(built.filter((x) => { const t = todayStock(todayName(x.name)); return t && t !== x.stock && !(t === 'sheet' && both.some((b) => x.name.startsWith(b.name))); }).map((x) => `${x.name}: priced as ${todayStock(todayName(x.name)) === 'sheet' ? 'plywood' : 'lumber'}, built ${x.stock === 'sheet' ? 'from plywood' : 'solid'}, ${x.material.replace(/,.*$/, '')}`))];
  const omittedNames = [...new Set(omitted.map((x) => `${x.name} (${x.stock}${x.stock === 'sheet' ? `, ${x.material.replace(/,.*$/, '')}` : `, ${x.material.replace(/ \(.*$/, '')}`})`))];
  const p1 = { ...priced, cases: [c], quote: { ...(priced.quote ?? {}), calc: { ...(priced.quote?.calc ?? {}), caseMaterials: 1 as const } } } as Project;
  const p2 = { ...p1, quote: { ...(p1.quote ?? {}), calc: { ...(p1.quote?.calc ?? {}), caseMaterials: 2 as const } } } as Project;
  const m1 = caseEstimate(c, p1).materials, m2 = caseEstimate(c, p2).materials;
  const lumberPly = (m: typeof m1) => m.filter((x) => /^Plywood|lumber$/.test(x.label)).reduce((s, x) => s + x.cost, 0);
  const t1 = quoteTotals(normalize(p1)), t2 = quoteTotals(normalize(p2));
  out.push(`## ${name}`, '',
    `- **Counted twice today:** ${both.length ? `${[...new Set(both.map((x) => x.name))].join(', ')}: ${(dupArea / 144).toFixed(1)} sq ft in the plywood area as well as in the lumber (the construction builds them solid)` : 'nothing'}.`,
    `- **Built but not priced today:** ${omittedNames.length ? omittedNames.join('; ') : 'nothing'}.`,
    `- **Priced as one stock, built as another:** ${mismatched.length ? mismatched.join('; ') : 'nothing'}.`,
    `- **Plywood and lumber, calculation 1 → 2:** ${money(lumberPly(m1))} → ${money(lumberPly(m2))} (${lumberPly(m2) >= lumberPly(m1) ? '+' : '−'}${money(Math.abs(lumberPly(m2) - lumberPly(m1)))}).`,
    `  - 1: ${m1.filter((x) => /^Plywood|lumber$/.test(x.label)).map((x) => `${x.label} ${money(x.cost)}`).join('; ')}`,
    `  - 2: ${m2.filter((x) => /^Plywood|lumber$/.test(x.label)).map((x) => `${x.label} ${money(x.cost)}${x.missing ? ' (price missing)' : ''}`).join('; ')}`,
    `- **Selling price (the job's quote), calculation 1 → 2:** ${money(t1.total)} → ${money(t2.total)} (${t2.total >= t1.total ? '+' : '−'}${money(Math.abs(t2.total - t1.total))}).`, '');
}
// ---------- Tables (CS-633): today's lumps against every component the table is built from ----------
out.push('# CS-633: table lumber, calculation 1 (today) against the engineering components, and the proposed calculation 2', '', 'Board feet from the engineering components (finished sizes plus its milling allowance, with its waste), against today’s lumps (top, legs, aprons or base, lip). Lumber at the A&M list or the table’s own $/BF. Calculation 1 prices a table with A&M’s lineal-foot board lines where it can; calculation 2 at A&M’s $/BF; so part of a difference is that pricing method, not the quantity.', '');
const tables: [string, DiningTable][] = [
  ['Walnut table, square legs', { ...newTable(), species: 'Walnut', base: 'legs', leg: 'square' } as DiningTable],
  ['White oak table, H stretcher and slatted shelf', { ...newTable(), species: 'White oak', base: 'legs', leg: 'tapered', stretchers: 'h', shelf: 'slats' } as DiningTable],
  ['Cherry trestle table', { ...newTable(), species: 'Cherry', base: 'trestle' } as DiningTable],
  ['Walnut top on a metal base', { ...newTable(), species: 'Walnut', base: 'legs', metal: { ...newMetalBase(), price: 1200 } } as DiningTable],
  ['Walnut bench', { ...newBench(), species: 'Walnut' } as DiningTable],
];
for (const [name, t] of tables) {
  const q1 = { ...priced, furniture: [t], cases: [], quote: { ...(priced.quote ?? {}), calc: { ...(priced.quote?.calc ?? {}), tableMaterials: 1 as const } } } as Project;
  const q2 = { ...q1, quote: { ...(q1.quote ?? {}), calc: { ...(q1.quote?.calc ?? {}), tableMaterials: 2 as const } } } as Project;
  const e1 = tableEstimate(t, q1), e2 = tableEstimate(t, q2);
  const eng = engineer(t), waste = eng.bf.rough ? eng.bf.withWaste / eng.bf.rough : 1;
  const comps = eng.components.filter((c) => c.bfEach > 0 && c.role !== 'metal' && c.role !== 'cushion');
  const lumpRoles = new Set(['top', 'leaf', 'breadboard', 'lip', 'leg', 'apron', 'post', 'foot', 'column']);
  const outside = comps.filter((c) => !lumpRoles.has(c.role) && !(t.base !== 'legs' && ['cleat', 'stretcher'].includes(c.role) && false));
  const lumber = (m: typeof e1.materials) => m.filter((x) => /lumber/.test(x.label)).reduce((a, x) => a + x.cost, 0);
  const r1 = quoteTotals(normalize(q1)).total, r2 = quoteTotals(normalize(q2)).total;
  out.push(`## ${name}`, '',
    `- **Board feet, calculation 1 (lumps) → 2 (components, with waste):** ${Math.round(e1.bf)} → ${Math.round(comps.reduce((a, c) => a + c.bfEach * c.qty, 0) * waste)}.`,
    `- **Components outside today’s lumps:** ${outside.length ? [...new Set(outside.map((c) => c.name))].join(', ') : 'none'}.`,
    `- **Lumber, 1 → 2:** ${money(lumber(e1.materials))} → ${money(lumber(e2.materials))}.`,
    `- **Selling price (the job's quote), 1 → 2:** ${money(r1)} → ${money(r2)} (${r2 >= r1 ? '+' : '−'}${money(Math.abs(r2 - r1))}).`, '');
}
out.push('## The solid grade: both methods, chosen per piece', '', '- The owner approved both: hybrid (visible solid wood, plywood bottom, sub-top, back and dividers, solid web frames) and traditional (solid case, bottom, sub-top, shiplapped back, dividers). The parts, construction, classification, wording and calculation 2 all follow the piece’s choice. An older solid piece with none chosen is built (and shown) as traditional, priced by calculation 1 as before, and flagged for a choice before release.', '');
out.push('## Proposal', '', '- Tables: calculation 2 (`quote.calc.tableMaterials = 2`) prices a table’s lumber from every engineering component (stretchers, shelves, slats, feet, columns; a metal base’s wooden top), by species.', '- Case pieces: calculation 2 (`quote.calc.caseMaterials = 2`) counts each manufactured component once, from the construction schedule: solid parts as lumber by species, sheet parts (backs and panels included) by sheet material and thickness, edge banding where an edge is banded.', '- It would apply to new estimates only once you approve it as the default for new jobs (`firstRead`); issued and signed estimates keep calculation 1, as CS-611 keeps other calculations. Selling-price standards are unchanged; only the material quantities the price is calculated from change.', '- Until then, nothing changes: every job reads calculation 1.', '');
console.log(out.join('\n'));
