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

const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const fixtures: [string, CasePiece][] = [
  ['Paint-grade dresser', { ...newCase('dresser'), grade: 'paint', species: 'Poplar' } as CasePiece],
  ['Stain-grade cherry dresser', { ...newCase('dresser'), grade: 'stain', species: 'Cherry' } as CasePiece],
  ['Stain-grade white oak nightstand', { ...newCase('nightstand'), grade: 'stain', species: 'White oak' } as CasePiece],
  ['Solid walnut sideboard', { ...newCase('sideboard'), grade: 'solid', species: 'Walnut' } as CasePiece],
];
const base = normalize(sampleProject());
// Prices for the sheets, so both calculations price the same materials (fictional, round numbers)
const priced: Project = { ...base, sheetPrices: { ...(base.sheetPrices ?? {}), '3/4" paint-grade birch plywood': 70, '3/4" cherry veneer plywood': 140, '3/4" white oak veneer plywood': 150, '1/4" cherry veneer plywood': 70, '1/4" white oak veneer plywood': 75, '1/4" birch plywood': 40, '1/4" MDF': 25, '3/4" walnut veneer plywood': 180 } } as Project;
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
out.push('## A disagreement inside the model, for the owner', '', '- The solid grade is described (on the case piece and in its parts list) as solid for what shows, with plywood for the back, bottom, sub-top and web frames; the construction schedule builds the bottom, sub-top and back solid (and the front web-frame rail in the species). Calculation 1 follows the description, calculation 2 the construction. Which is intended decides most of the solid sideboard’s difference.', '');
out.push('## Proposal', '', '- Calculation 2 (`quote.calc.caseMaterials = 2`) counts each manufactured component once, from the construction schedule: solid parts as lumber by species, sheet parts (backs and panels included) by sheet material and thickness, edge banding where an edge is banded.', '- It would apply to new estimates only once you approve it as the default for new jobs (`firstRead`); issued and signed estimates keep calculation 1, as CS-611 keeps other calculations. Selling-price standards are unchanged; only the material quantities the price is calculated from change.', '- Until then, nothing changes: every job reads calculation 1.', '');
console.log(out.join('\n'));
