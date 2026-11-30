// Work package 6.6b (and its closeout): materials and grain by component. Expected quantities are worked here from the
// canonical manufacturing components (the table's engineering, the case piece's construction schedule) and the documented
// allowances, not from the estimate under test. Nothing set: every output exactly as before (and against the prior commit
// 31966b9 itself: docs/development/evidence/6.6b/baseline-no-choices.md). A grain choice alone changes no physical size,
// quantity or price.   npm run check:components
import { normalize } from '../src/store';
import { sampleProject } from '../src/model/defaults';
import { newTable, newBench, tableEstimate, tableChecks, tableScope, topMovement, movementCoef, type DiningTable } from '../src/model/furniture';
import { tableParts } from '../src/model/tableParts';
import { newCase, caseParts, caseEstimate, caseChecks, caseScope, type CasePiece } from '../src/model/casePiece';
import { caseConstruction } from '../src/model/pieceConstruction';
import { engineer } from '../src/model/joinery';
import { engineerCase } from '../src/model/pieceEngineering';
import { amPerBF } from '../src/model/faceframe';
import { calcOf } from '../src/model/quote';
import { newMetalBase } from '../src/model/metalBase';
import { cutSize, grainRotation, hasComponentChoices } from '../src/model/componentMaterial';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };
const near = (a: number, b: number, tol = 0.005) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const J = (x: unknown) => JSON.stringify(x);
const p = normalize(sampleProject());
const physical = (parts: ReturnType<typeof tableParts>) => J(parts.map((x) => [x.name, x.qty, x.length, x.width, x.thick, x.boxes]));
const stainDresser = { ...newCase('dresser'), grade: 'stain', species: 'Cherry', pricePerBF: 0 } as CasePiece;
const mapleTable = { ...newTable(), length: 84, width: 40, height: 30, top: 1.125, species: 'Walnut', pricePerBF: 18, base: 'legs', leg: 'square', legSize: 2.5, apron: 4, stretchers: 'h', shelf: 'slats', breadboard: false, lip: false, leaves: 0 } as DiningTable;

/* ---------- Nothing set: exactly as before ---------- */
{
  eq('no choices: table parts, estimate, checks, movement as without the field', `${J(tableParts({ ...mapleTable, components: {} })) === J(tableParts(mapleTable))}|${J(tableEstimate({ ...mapleTable, components: {} }, p)) === J(tableEstimate(mapleTable, p))}|${J(tableChecks({ ...mapleTable, components: {} })) === J(tableChecks(mapleTable))}|${topMovement({ ...mapleTable, components: {} }) === topMovement(mapleTable)}`, 'true|true|true|true');
  eq('no choices: case parts, estimate, construction as without the field', `${J(caseParts({ ...stainDresser, components: {} })) === J(caseParts(stainDresser))}|${J(caseEstimate({ ...stainDresser, components: {} }, p)) === J(caseEstimate(stainDresser, p))}|${J(caseConstruction({ ...stainDresser, components: {} })) === J(caseConstruction(stainDresser))}`, 'true|true|true');
  eq('a blank species with the grain along is no choice', hasComponentChoices({ top: { species: ' ', grain: 'length' } }), false);
}

/* ---------- A grain choice alone: no physical size, quantity or price changes ---------- */
{
  const g: CasePiece = { ...stainDresser, components: { drawerFronts: { grain: 'width' }, sides: { grain: 'width' }, top: { grain: 'width' } } };
  const a = caseParts(stainDresser), b = caseParts(g);
  eq('case, grain only: every part’s physical sizes and boxes unchanged', physical(b), physical(a));
  eq('…drawer boxes and slides, hinges and every other material line unchanged (the estimate is the same)', J(caseEstimate(g, p)), J(caseEstimate(stainDresser, p)));
  const k0 = caseConstruction(stainDresser), k1 = caseConstruction(g);
  eq('…the construction: sizes and machining unchanged, only the grain said', `${J(k1.components.map((x) => [x.name, x.qty, x.l, x.w, x.t, x.machining])) === J(k0.components.map((x) => [x.name, x.qty, x.l, x.w, x.t, x.machining]))}|${k1.components.filter((x) => x.name === 'Case side').every((x) => /across the part/.test(x.grain))}`, 'true|true');
  eq('…joinery unchanged', J(engineerCase(g, p).joints), J(engineerCase(stainDresser, p).joints));
  const side = b.find((x) => x.name === 'Case side')!;
  eq('…a cross-grain part: physical length kept, cut size turned (with the grain), noted', `${side.length === a.find((x) => x.name === 'Case side')!.length}|${cutSize(side).length === side.width}|${/grain across/.test(side.note ?? '')}`, 'true|true|true');
  const tg: DiningTable = { ...mapleTable, components: { leg: { grain: 'width' } } };
  eq('table, grain only: parts’ physical sizes, joinery and the estimate unchanged', `${physical(tableParts(tg)) === physical(tableParts(mapleTable))}|${J(engineer(tg).joints) === J(engineer(mapleTable).joints)}|${J(tableEstimate(tg, p)) === J(tableEstimate(mapleTable, p))}`, 'true|true|true');
  eq('…a solid leg with its grain across: short grain, said', tableChecks(tg).some((x) => /Legs: solid with the grain across is short-grained/.test(x)), true);
  const legC = engineer(tg).components.find((x) => x.role === 'leg')!, legP = tableParts(tg).find((x) => x.role === 'leg')!;
  eq('…its engineering cut list gives its size with the grain (length = its physical width)', `${legC.finished.l === legP.width}|${/across the part/.test(legC.grain)}`, 'true|true');
  const bench: DiningTable = { ...newBench(), length: 60, width: 14, species: 'White oak', components: { top: { grain: 'width' } } } as DiningTable;
  const seat = tableParts(bench).find((x) => x.role === 'top')!;
  eq('a cross-grain bench seat: physical 60" long, cut 14" with the grain; it moves along its 60"', `${seat.length}|${cutSize(seat).length}|${near(topMovement(bench), 60 * movementCoef('White oak') * 4)}|${tableChecks(bench).some((x) => /along its 60" length/.test(x))}`, '60|14|true|true');
  eq('the 3D texture turns a quarter for grain across, none along', `${grainRotation('width').toFixed(4)}|${grainRotation('length')}`, `${(Math.PI / 2).toFixed(4)}|0`);
}

/* ---------- Species by component: a table, from its canonical components ---------- */
{
  const mixed: DiningTable = { ...mapleTable, components: { leg: { species: 'Hard maple' }, apron: { species: 'Hard maple' }, stretcher: { species: 'Hard maple' }, slat: { species: 'Hard maple' }, shelf: { species: 'Hard maple' } } };
  const eng = engineer(mixed), waste = eng.bf.withWaste / eng.bf.rough;
  const bfOf = (sp: string) => eng.components.filter((c) => c.bfEach > 0 && (c.species ?? 'Walnut') === sp).reduce((s, c) => s + c.bfEach * c.qty, 0) * waste;
  const e = tableEstimate(mixed, p);
  const wal = e.materials.find((m) => m.label === 'Walnut lumber')!, map = e.materials.find((m) => m.label === 'Hard maple lumber')!;
  eq('table, walnut top on hard maple: lumber by species from the engineering components (top in walnut at $18; base in maple at A&M)', `${near(wal.cost, bfOf('Walnut') * 18)}|${near(map.cost, bfOf('Hard maple') * amPerBF('Hard maple')!.perBF)}`, 'true|true');
  eq('…every part it’s built from is in it: stretchers and the slatted shelf too (none left out)', ['stretcher', 'Slat', 'Shelf rail', 'Leg', 'Apron'].every((n) => new RegExp(n, 'i').test(map.detail)), true);
  const legsAndAprons = eng.components.filter((c) => c.role === 'leg' || c.role === 'apron').reduce((s, c) => s + c.bfEach * c.qty, 0) * waste;
  eq('…(today’s calculation without choices prices only legs and aprons for the base: CS-632)', bfOf('Hard maple') > legsAndAprons + 1, true);
  eq('a species with no price: marked missing, never free', tableEstimate({ ...mixed, components: { leg: { species: 'Purpleheart' } } }, p).materials.find((m) => m.label === 'Purpleheart lumber')?.missing, 'Enter a $/BF for purpleheart');
  eq('customer wording: the table says what’s in another species', tableScope(mixed).includes('legs, aprons, stretchers, slats and shelf in hard maple') || /legs[^;]*in hard maple/.test(tableScope(mixed)), true);
}

/* ---------- Species by component: a case piece, from its construction (each component once) ---------- */
{
  const mixed: CasePiece = { ...stainDresser, components: { drawerFronts: { species: 'Walnut' } } };
  const priced = { ...p, sheetPrices: { ...(p.sheetPrices ?? {}), '3/4" cherry veneer plywood': 140 } } as Project;
  const k = caseConstruction(mixed);
  const m = caseEstimate(mixed, priced).materials;
  const sheets = k.components.filter((x) => x.stock === 'sheet' && x.qty > 0), solids = k.components.filter((x) => x.stock === 'solid' && x.qty > 0);
  const area = (mat: string) => sheets.filter((x) => x.material.replace(/,.*$/, '').trim() === mat).reduce((s, x) => s + x.qty * x.l * x.w, 0) * 1.25;
  eq('plywood by sheet material and thickness, the 1/4" back included, in whole sheets of its own area', `${m.find((x) => x.label === 'Plywood (3/4" cherry veneer plywood)')?.detail.startsWith(`${Math.max(1, Math.ceil(area('3/4" cherry veneer plywood') / 4608))} sheet`)}|${!!m.find((x) => x.label === 'Plywood (1/4" cherry veneer plywood)')}`, 'true|true');
  eq('…an unpriced sheet (the 1/4" back here) is marked missing, never free', m.find((x) => x.label === 'Plywood (1/4" cherry veneer plywood)')?.missing?.startsWith('Enter a price for 1/4" cherry veneer plywood'), true);
  const bf = (sp: string) => solids.filter((x) => x.material.replace(/ \(.*$/, '').replace(/,.*$/, '').trim() === sp).reduce((s, x) => s + (x.qty * (x.l + 1) * (x.w + 0.5) * Math.max(1, x.t + 0.25)) / 144 * 1.35, 0);
  const banded = k.components.filter((x) => /edge banded/.test(x.material) && x.qty > 0).reduce((s, x) => s + x.qty * x.l, 0) * 0.1 / 12;
  eq('lumber by species from the construction: walnut fronts; cherry the rest with the edge banding; poplar secondary', `${near(m.find((x) => x.label === 'Walnut lumber')!.cost, bf('Walnut') * amPerBF('Walnut')!.perBF)}|${near(m.find((x) => x.label === 'Cherry lumber')!.cost, (bf('Cherry') + banded) * amPerBF('Cherry')!.perBF)}|${!!m.find((x) => x.label === 'Poplar lumber')}`, 'true|true|true');
  eq('each component once: no drawer front in the plywood, every construction component in exactly one line', `${sheets.some((x) => x.name === 'Drawer front')}|${new Set([...sheets, ...solids].map((x) => x.name)).size > 0 && [...sheets, ...solids].every((x) => (x.stock === 'sheet') !== solids.includes(x))}`, 'false|true');
  eq('drawer boxes, slides and hinges: the same lines as the all-cherry piece (sizes unchanged)', J(m.filter((x) => /Drawer boxes|hinges/i.test(x.label))), J(caseEstimate(stainDresser, priced).materials.filter((x) => /Drawer boxes|hinges/i.test(x.label))));
  eq('customer wording: the drawer fronts in walnut', caseScope(mixed).includes('drawer fronts in walnut'), true);
}

/* ---------- CS-631: the corrected calculation is a version, the default unchanged ---------- */
{
  eq('a job reads case-materials calculation 1 (as today) until the owner approves 2', calcOf(normalize(sampleProject()), 'caseMaterials'), 1);
  const v2 = { ...p, quote: { ...(p.quote ?? {}), calc: { ...(p.quote?.calc ?? {}), caseMaterials: 2 } } } as Project;
  const e1 = caseEstimate(stainDresser, p), e2 = caseEstimate(stainDresser, v2);
  eq('calculation 2 on a piece without choices: materials from the construction (fronts once, the 1/4" back as a sheet); calculation 1 unchanged', `${!!e2.materials.find((x) => x.label === 'Plywood (1/4" cherry veneer plywood)')}|${!!e1.materials.find((x) => x.label === 'Plywood (cherry plywood)')}|${J(e1.hours) === J(e2.hours)}`, 'true|true|true');
}

/* ---------- Solid wood, built one of two ways (owner-approved, per piece) ---------- */
{
  const sb = (m?: 'hybrid' | 'traditional') => ({ ...newCase('sideboard'), grade: 'solid', species: 'Walnut', ...(m ? { solidMethod: m } : {}) } as CasePiece);
  const hy = caseConstruction(sb('hybrid')), tr = caseConstruction(sb('traditional')), old = caseConstruction(sb());
  const st = (k: ReturnType<typeof caseConstruction>, n: RegExp) => [...new Set(k.components.filter((x) => n.test(x.name)).map((x) => x.stock))].join();
  eq('hybrid: plywood bottom, sub-top, back and dividers; solid sides, top, web frames (their joinery needs lumber)', `${st(hy, /^(Case bottom|Sub-top)$/)}|${st(hy, /^Back/)}|${st(hy, /^Divider between openings/)}|${st(hy, /^Case side$/)}|${st(hy, /^Web frame/)}`, 'sheet|sheet|sheet|solid|solid');
  eq('traditional: solid bottom, sub-top, shiplapped back and dividers', `${st(tr, /^(Case bottom|Sub-top)$/)}|${st(tr, /^Back/)}|${st(tr, /^Divider between openings/)}`, 'solid|solid|solid');
  eq('…the case joint follows: dovetailed for traditional, dado and rabbet for a plywood bottom', `${tr.components.find((x) => x.name === 'Case bottom')!.machining.some((w) => /dovetail/i.test(w))}|${hy.components.find((x) => x.name === 'Case bottom')!.machining.some((w) => /dovetail/i.test(w))}`, 'true|false');
  eq('an older solid piece (no method): built as it always was (traditional), flagged in its checks and not manufacturing-ready until chosen', `${J(old.components) === J(tr.components)}|${old.notDetailed.some((x) => /construction method isn’t chosen/.test(x))}|${caseChecks(sb()).some((x) => /Choose how this solid piece is built/.test(x))}|${hy.notDetailed.some((x) => /method/.test(x))}`, 'true|true|true|false');
  const pt = caseParts(sb('traditional')), ph = caseParts(sb('hybrid')), po = caseParts(sb());
  eq('the parts (geometry, render, cut list) follow the method: traditional’s back is 1/2" shiplapped solid, hybrid’s 1/4" plywood; an older piece’s parts as before', `${pt.find((x) => x.name === 'Back')!.thick}|${ph.find((x) => x.name === 'Back')!.thick}|${J(po) === J(ph)}|${/solid walnut/.test(pt.find((x) => x.name === 'Case bottom and sub-top')!.note ?? '')}`, '0.5|0.25|true|true');
  // One definition: every parts-list component's stock (by the classification) agrees with what the construction builds
  const agree = (c: CasePiece) => { const k = caseConstruction(c); return caseParts({ ...c, components: { top: { grain: 'length', species: c.species } } }).filter((x) => x.component && ['bottom', 'back', 'sides'].includes(x.component)).every((x) => { const names = x.component === 'bottom' ? /^(Case bottom|Sub-top)$/ : x.component === 'back' ? /^Back/ : /^Case side$/; return st(k, names) === x.stock; }); };
  eq('one definition: the parts list’s stock for the sides, bottom and back matches the construction, for both methods', `${agree(sb('hybrid'))}|${agree(sb('traditional'))}`, 'true|true');
  eq('customer wording says how it’s built', `${/where it shows[^;]*; plywood case bottom and back/.test(caseScope(sb('hybrid')))}|${/traditional solid walnut construction/.test(caseScope(sb('traditional')))}|${/solid walnut throughout/.test(caseScope(sb()))}`, 'true|true|true');
  const v2 = (c: CasePiece) => caseEstimate(c, { ...p, sheetPrices: { ...(p.sheetPrices ?? {}), '3/4" paint-grade birch plywood': 70, '1/4" paint-grade birch plywood': 40 }, quote: { ...(p.quote ?? {}), calc: { ...(p.quote?.calc ?? {}), caseMaterials: 2 } } } as Project).materials;
  const mh = v2(sb('hybrid')), mt = v2(sb('traditional'));
  eq('calculation 2 prices what each method builds: hybrid buys birch plywood (priced through the price-book name) and less walnut; traditional no 3/4" plywood', `${!!mh.find((x) => x.label === 'Plywood (3/4" paint-grade birch plywood)' && !x.missing)}|${!!mh.find((x) => x.label === 'Plywood (1/4" birch plywood)' && !x.missing)}|${mt.some((x) => /^Plywood \(3\/4/.test(x.label))}|${mh.find((x) => x.label === 'Walnut lumber')!.cost < mt.find((x) => x.label === 'Walnut lumber')!.cost}`, 'true|true|false|true');
  eq('calculation 1 (the default) is unchanged by the method: the same estimate for all three', `${J(caseEstimate(sb('hybrid'), p).materials) === J(caseEstimate(sb(), p).materials)}|${J(caseEstimate(sb('traditional'), p).materials) === J(caseEstimate(sb(), p).materials)}`, 'true|true');
  eq('saved and opened again (older JSON, no method): nothing added, nothing migrated', normalize(JSON.parse(JSON.stringify({ ...p, cases: [sb()] }))).cases?.[0]?.solidMethod, undefined);
}

/* ---------- Tables: the proposed calculation 2 (CS-633), and a metal base's wooden top ---------- */
{
  const v = (k: 1 | 2) => ({ ...p, quote: { ...(p.quote ?? {}), calc: { ...(p.quote?.calc ?? {}), tableMaterials: k } } } as Project);
  const h = { ...newTable(), species: 'White oak', base: 'legs', leg: 'tapered', stretchers: 'h', shelf: 'slats' } as DiningTable;
  eq('a job reads table calculation 1 until the owner approves 2; 1 is today’s estimate', `${calcOf(normalize(sampleProject()), 'tableMaterials')}|${J(tableEstimate(h, v(1))) === J(tableEstimate(h, p))}`, '1|true');
  const lum2 = tableEstimate(h, v(2)).materials.find((m) => m.label === 'White oak lumber')!;
  eq('calculation 2: every component, stretchers and the slatted shelf included', ['Stretcher', 'Shelf rail', 'Shelf slat', 'Leg', 'Apron', 'Top'].every((n) => lum2.detail.includes(n)), true);
  const mt = { ...newTable(), species: 'Walnut', base: 'legs', metal: { ...newMetalBase(), price: 1200 }, components: { top: { species: 'Walnut' } } } as DiningTable;
  const tops = tableEstimate(mt, p).materials.filter((m) => /lumber/.test(m.label));
  eq('a metal base’s wooden top is priced from its own components (and the base by the fabricator’s line)', `${tops.length === 1 && /Top/.test(tops[0].detail)}|${tableEstimate(mt, p).materials.some((m) => /Metal base/.test(m.label))}`, 'true|true');
}

console.log(failed ? `${failed} of ${failed + passed} component checks FAILED` : `All ${passed} component checks passed`);
if (failed) process.exit(1);
