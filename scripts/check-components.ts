// Work package 6.6b: materials and grain by component, on a mixed-material table, a bench with a cross-grain
// seat, and a case piece with fronts of another species and cross-grain sides. Expected quantities and costs
// are worked here from the inputs and the documented allowances (rough board feet: +2" length and +1" width on
// the top, ×1.35; legs (length+2) × (size+½)², aprons 2(L+W) × (apron+½) × 7/8", ×1.3; a case's solid parts
// (L+1)(W+½)(T+¼)/144 … as caseEstimate documents them), not taken from the code under test. Nothing set:
// every output is exactly as before.   npm run check:components
import { normalize } from '../src/store';
import { sampleProject } from '../src/model/defaults';
import { newTable, newBench, tableEstimate, tableChecks, topMovement, movementCoef, type DiningTable } from '../src/model/furniture';
import { tableParts } from '../src/model/tableParts';
import { newCase, caseParts, caseEstimate, caseChecks, type CasePiece } from '../src/model/casePiece';
import { caseConstruction } from '../src/model/pieceConstruction';
import { engineer } from '../src/model/joinery';
import { amPerBF, roughQuarters } from '../src/model/faceframe';
import { grainRotation, hasComponentChoices } from '../src/model/componentMaterial';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const p = normalize(sampleProject());

/* ---------- Nothing set: exactly as before ---------- */
{
  const t: DiningTable = { ...newTable(), species: 'Walnut', base: 'legs', leg: 'square' } as DiningTable;
  eq('no choices: the parts are exactly as before (same objects’ content, no material fields added)', JSON.stringify(tableParts({ ...t, components: {} })), JSON.stringify(tableParts(t)));
  eq('…and the estimate, checks and movement too', `${JSON.stringify(tableEstimate({ ...t, components: {} }, p)) === JSON.stringify(tableEstimate(t, p))}|${JSON.stringify(tableChecks({ ...t, components: {} })) === JSON.stringify(tableChecks(t))}|${topMovement({ ...t, components: {} }) === topMovement(t)}`, 'true|true|true');
  eq('a blank species with the grain along is no choice (an older job, or one set back to default)', hasComponentChoices({ top: { species: ' ', grain: 'length' } }), false);
  const c: CasePiece = { ...newCase('dresser'), grade: 'stain', species: 'Cherry' } as CasePiece;
  eq('no choices on a case piece: parts, estimate, construction exactly as before', `${JSON.stringify(caseParts({ ...c, components: {} })) === JSON.stringify(caseParts(c))}|${JSON.stringify(caseEstimate({ ...c, components: {} }, p)) === JSON.stringify(caseEstimate(c, p))}|${JSON.stringify(caseConstruction({ ...c, components: {} })) === JSON.stringify(caseConstruction(c))}`, 'true|true|true');
}

/* ---------- A walnut table on a hard maple base ---------- */
{
  const t: DiningTable = { ...newTable(), length: 84, width: 40, height: 30, top: 1.125, species: 'Walnut', pricePerBF: 18, base: 'legs', leg: 'square', legSize: 2.5, apron: 4, breadboard: false, lip: false, leaves: 0, metal: undefined } as DiningTable;
  const mixed: DiningTable = { ...t, components: { leg: { species: 'Hard maple' }, apron: { species: 'Hard maple' } } };
  const parts = tableParts(mixed);
  eq('parts carry their component, species and stock: walnut top, maple legs and aprons, all solid', [...new Set(parts.filter((x) => x.component).map((x) => `${x.component}:${x.species}:${x.stock}`))].sort().join(' '), [...new Set(parts.filter((x) => x.component).map((x) => `${x.component}:${x.component === 'leg' || x.component === 'apron' ? 'Hard maple' : 'Walnut'}:solid`))].sort().join(' '));
  eq('…the geometry is the same as the all-walnut table (canonical boxes unchanged)', JSON.stringify(parts.map((x) => x.boxes)), JSON.stringify(tableParts(t).map((x) => x.boxes)));
  // Board feet by hand from the documented allowances
  const q = (fin: number) => roughQuarters(fin) / 4;
  const topBF = ((84 + 2) * (40 + 1) * q(1.125)) / 144 * 1.35;
  const legsBF = (4 * ((30 - 1.125 + 2) * 3 * 3)) / 144 * 1.3;
  const apronsBF = ((2 * (84 + 40)) * (4 + 0.5) * q(0.875)) / 144 * 1.3;
  const e = tableEstimate(mixed, p);
  const wal = e.materials.find((m) => m.label === 'Walnut lumber'), map = e.materials.find((m) => m.label === 'Hard maple lumber');
  const maplePrice = amPerBF('Hard maple')!.perBF;
  eq('lumber by species: walnut (the top) at the table’s own $18/BF; maple (legs and aprons) at the A&M list', `${!!wal && near(wal.cost, topBF * 18)}|${!!map && near(map.cost, (legsBF + apronsBF) * maplePrice)}`, 'true|true');
  const plain = tableEstimate(t, p);
  eq('…the total board feet are the same as all-walnut (the same lumps, split by part), and equal the hand-worked top + legs + aprons', `${near(e.bf, plain.bf)}|${near(topBF + legsBF + apronsBF, plain.bf)}`, 'true|true');
  eq('…hours are unchanged (materials don’t change the work)', JSON.stringify(e.hours) === JSON.stringify(plain.hours), true);
  const eng = engineer(mixed);
  eq('engineering components: the legs say hard maple, the top doesn’t repeat the table’s walnut', `${eng.components.filter((x) => x.role === 'leg').every((x) => /Hard maple/.test(x.grain))}|${eng.components.filter((x) => x.role === 'top').every((x) => !/Walnut/.test(x.grain))}`, 'true|true');
  eq('no price missing: both species are priced', e.materials.some((m) => m.missing), false);
  const unpriced = tableEstimate({ ...mixed, components: { leg: { species: 'Purpleheart' } } }, p);
  eq('a species with no price: its lumber line says it’s missing (never $0 as if free)', unpriced.materials.find((m) => m.label === 'Purpleheart lumber')?.missing, 'Enter a $/BF for purpleheart');
}

/* ---------- Grain: a cross-grain bench seat, and a cross-grain leg ---------- */
{
  const b: DiningTable = { ...newBench(), length: 60, width: 14, species: 'White oak', components: { top: { grain: 'width' } } } as DiningTable;
  const seat = tableParts(b).find((x) => x.component === 'top')!;
  eq('a seat with its grain across: its length and width given with the grain (14" along it, 60" across), noted, the geometry unchanged', `${seat.length}|${seat.width}|${/grain across/.test(seat.note ?? '')}|${JSON.stringify(seat.boxes) === JSON.stringify(tableParts({ ...b, components: undefined }).find((x) => x.role === 'top')!.boxes)}`, '14|60|true|true');
  eq('…it moves along its 60" length, not its 14" depth', near(topMovement(b), 60 * movementCoef('White oak') * 4), true);
  eq('…and the checks say so (fasten it to move that way)', tableChecks(b).some((x) => /moves about [\d.]+" along its 60" length/.test(x)), true);
  const legs: DiningTable = { ...newTable(), species: 'Cherry', base: 'legs', components: { leg: { grain: 'width' } } } as DiningTable;
  eq('a solid leg with its grain across: short grain, said', tableChecks(legs).some((x) => /Legs: solid with the grain across is short-grained/.test(x)), true);
  eq('the 3D texture turns a quarter for grain across, none along', `${grainRotation('width').toFixed(4)}|${grainRotation('length')}|${grainRotation(undefined)}`, `${(Math.PI / 2).toFixed(4)}|0|0`);
}

/* ---------- A cherry case with walnut drawer fronts and cross-grain plywood sides ---------- */
{
  const c: CasePiece = { ...newCase('dresser'), grade: 'stain', species: 'Cherry', pricePerBF: 0 } as CasePiece;
  const mixed: CasePiece = { ...c, components: { drawerFronts: { species: 'Walnut' }, sides: { grain: 'width' } } };
  const parts = caseParts(mixed);
  const fronts = parts.filter((x) => x.component === 'drawerFronts'), sides = parts.filter((x) => x.component === 'sides');
  eq('drawer fronts: walnut, solid; sides: cherry veneer plywood with the grain across (length and width swapped)', `${fronts.every((x) => x.species === 'Walnut' && x.stock === 'solid')}|${sides.every((x) => x.species === 'Cherry' && x.stock === 'sheet' && x.grain === 'width')}|${sides[0].length === caseParts(c).find((x) => x.name === 'Case side')!.width}`, 'true|true|true');
  eq('cross-grain plywood is no short-grain problem (its face veneer is only how it looks)', caseChecks(mixed).some((x) => /short-grained/.test(x)), false);
  // Each part counted once, by its stock: plywood area by sheet material, lumber by species
  const e = caseEstimate(mixed, p);
  const sheetArea = parts.filter((x) => x.qty > 0 && x.stock === 'sheet' && x.thick === 0.75).reduce((s, x) => s + x.qty * x.length * x.width, 0) * 1.25;
  const ply = e.materials.find((m) => m.label === 'Plywood (cherry plywood)');
  eq('plywood: cherry, by the area of the plywood parts (each once), ×1.25, in whole sheets', ply?.detail.startsWith(`${Math.max(1, Math.ceil(sheetArea / (48 * 96)))} sheet`), true);
  const walnutBF = fronts.reduce((s, x) => s + (x.qty * x.length * x.width * Math.max(1, x.thick + 0.25)) / 144, 0) * 1.35;
  const walLine = e.materials.find((m) => m.label === 'Walnut lumber');
  eq('walnut lumber: the drawer fronts’ board feet at the A&M walnut price', !!walLine && near(walLine.cost, walnutBF * amPerBF('Walnut')!.perBF), true);
  eq('cherry lumber: the rest of the solid parts (top, legs or plinth…), never the fronts', /drawerFronts/.test(e.materials.find((m) => m.label === 'Cherry lumber')?.detail ?? ''), false);
  const k = caseConstruction(mixed);
  eq('the construction schedule: drawer fronts in walnut, sides with the grain across', `${k.components.filter((x) => x.name === 'Drawer front').every((x) => /^Walnut \(solid\)/.test(x.material))}|${k.components.filter((x) => x.name === 'Case side').every((x) => /across the part/.test(x.grain))}`, 'true|true');
}

console.log(failed ? `${failed} of ${failed + passed} component checks FAILED` : `All ${passed} component checks passed`);
if (failed) process.exit(1);
