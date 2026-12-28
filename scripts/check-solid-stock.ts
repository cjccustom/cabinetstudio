// Solid stock requirements, the board-by-board optimizer and its outputs, on fictional parts and projects.
// npm run check:solid-stock
import { sampleProject } from '../src/model/defaults';
import { ffStockOf, LEGACY_FF_WASTE } from '../src/model/faceframe';
import { normalize } from '../src/store';
import { newTable } from '../src/model/furniture';
import type { DiningTable } from '../src/model/types';
import { engineer } from '../src/model/joinery';
import {
  blanksOf, catalogFor, defaultSolidStock, planFrom, requirementFor, solidStockPlan, verifyPlan,
  type SolidRequirement, type SolidStockSettings, type StockBoard,
} from '../src/model/solidStock';
import { boardSvg, requirementsCsv, solidStockHtml, waterfall } from '../src/model/solidStockReport';

let pass = 0, fail = 0;
const ok = (cond: unknown, what: string) => { if (cond) pass++; else { fail++; console.log('FAIL', what); } };
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;

const S = (o: Partial<SolidStockSettings> = {}): SolidStockSettings => ({ ...defaultSolidStock, ...o });
const am = (sp: string) => catalogFor(sp, undefined, defaultSolidStock);
/** A yard that sells only one size, to test the packing itself. */
const only = (w: number, t = 0.75, perLF = 3): ((sp: string) => StockBoard[]) => (sp) => [{ species: sp, t, w, kind: 's4s', size: `${t} x ${w}`, perLF }];
const reqs = (list: { name: string; l: number; w: number; t?: number; n?: number; species?: string }[], s = S()): SolidRequirement[] =>
  list.flatMap((x) => Array.from({ length: x.n ?? 1 }, (_, i) => requirementFor({ id: `T/${x.name}#${i + 1}`, name: x.name, species: x.species ?? 'Red oak', l: x.l, w: x.w, t: x.t ?? 0.75 }, s)));
const planOf = (r: SolidRequirement[], s = S(), cat = am) => planFrom({ requirements: r, framing: [], notCovered: [] }, s, cat);

// 1. Narrow face-frame parts: three 1 1/2" strips come from one 3/4 x 5-1/2 (the old rule got two)
{
  const p = planOf(reqs([{ name: 'Stile', l: 60, w: 1.5, n: 3 }]), S(), only(5.5));
  ok(p.groups[0].boards.length === 1, 'three 1 1/2" stiles from one 1x6');
  ok(p.groups[0].boards[0].strips.length === 3, 'three strips across the board');
  ok(verifyPlan(p).length === 0, `narrow parts verify: ${verifyPlan(p).join('; ')}`);
}
// 2. Short rails share a strip end to end, and mix with other widths in the same board
{
  const p = planOf(reqs([{ name: 'Stile', l: 60, w: 1.5, n: 2 }, { name: 'Rail', l: 14, w: 1.5, n: 4 }, { name: 'Mid rail', l: 14, w: 2, n: 2 }]), S(), only(5.5));
  ok(p.totals.optimized.boards === 1, `stiles, short rails and wider rails on one 8' board (got ${p.totals.optimized.boards})`);
  ok(verifyPlan(p).length === 0, 'mixed widths verify');
}
// 3. Long stiles go on a board long enough, never on an 8' one; the board length is chosen, not defaulted
{
  const p = planOf(reqs([{ name: 'Tall stile', l: 107, w: 1.5, n: 2 }]), S(), only(5.5));
  const b = p.groups[0].boards;
  ok(b.length === 1 && b[0].l === 120, `107" stiles on one 10' board (got ${b.map((x) => x.l).join(',')})`);
  const q = planOf(reqs([{ name: 'Rail', l: 20, w: 1.5, n: 3 }]), S(), only(5.5));
  ok(q.groups[0].boards[0].l === 96, 'short parts alone: the shortest board');
}
// 4. A part longer than any board is reported, not silently given a board
{
  const p = planOf(reqs([{ name: 'Beam face', l: 200, w: 3 }]), S(), only(5.5));
  ok(p.unmakeable.length === 1 && p.groups[0].boards.length === 0, 'a 200" part is unmakeable');
  ok(p.warnings.some((w) => /Can't be made/.test(w) && /Beam face/.test(w)), 'and the plan says so');
  ok(verifyPlan(p).length === 0, 'an unmakeable part counts as accounted for');
}
// 5. Wide parts: glued up edge to edge, every strip physically on a board
{
  const r = reqs([{ name: 'Panel', l: 40, w: 16, t: 1 }])[0];
  ok(r.how === 'glue-up' && (r.glueUp?.strips ?? 0) >= 3, `16" panel glued up (${r.how}, ${r.glueUp?.strips})`);
  ok(r.stockT >= 1 + defaultSolidStock.flatten - 1e-6, 'a glued panel is made from stock thick enough to flatten');
  const strips = blanksOf(r);
  ok(strips.length === r.glueUp!.strips && strips.every((b) => b.w <= defaultSolidStock.maxGlueBoard + 1e-6), 'glue-up strips no wider than the glue board');
  ok(near(strips.reduce((t, b) => t + b.w, 0) - 2 * defaultSolidStock.glueJoint * strips.length, r.rough.w, 0.07), 'glue-up strips add up to the panel width');
  const p = planOf([r]);
  ok(verifyPlan(p).length === 0, 'wide glue-up verifies');
  // A 6" part from a 1x6 isn't possible: the next board width up, never a 5-1/2" board
  const q = planOf(reqs([{ name: 'Baseboard', l: 30, w: 6 }]));
  ok(q.groups[0].boards[0].w >= 6.0625, `6" baseboard from a wider board (got ${q.groups[0].boards[0].size})`);
}
// 6. Laminated legs: thicker than any stock, face-glued in layers
{
  const r = reqs([{ name: 'Leg', l: 28.75, w: 3, t: 3 }])[0];
  ok(r.how === 'laminate' && r.lamination!.layers === 2, `3" leg laminated in 2 layers (${r.how})`);
  ok(r.lamination!.layers * r.lamination!.layerT >= 3 + defaultSolidStock.flatten - 1e-6, 'the layers make the leg with flattening');
  const p = planOf(reqs([{ name: 'Leg', l: 28.75, w: 3, t: 3, n: 4 }]));
  ok(p.groups.length === 1 && verifyPlan(p).length === 0, 'four laminated legs verify');
  ok(p.groups[0].boards.reduce((t, b) => t + b.strips.reduce((x, s) => x + s.items.length, 0), 0) === 8, 'eight lamination layers cut');
}
// 7. Offcuts are kept and reported; shop inventory is used before anything is bought
{
  const p = planOf(reqs([{ name: 'Rail', l: 40, w: 1.5 }]), S(), only(5.5));
  ok(p.groups[0].boards[0].offcuts.length > 0, 'leftovers become offcuts');
  const inv = S({ inventory: [{ species: 'Red oak', t: 0.75, w: 5.5, l: 60, qty: 1, label: 'shop 1x6' }] });
  const q = planOf(reqs([{ name: 'Rail', l: 40, w: 1.5 }]), inv, only(5.5));
  ok(q.groups[0].boards[0].kind === 'inventory' && q.totals.optimized.boards === 0 && q.totals.optimized.cost === 0, 'inventory used first, nothing bought');
}
// 8. Material conservation and one scenario: C, D and the boards all agree; D = C + spares, rounded once
{
  const r = reqs([{ name: 'Stile', l: 90, w: 1.5, n: 12 }, { name: 'Rail', l: 18, w: 2.5, n: 14 }, { name: 'Top', l: 50, w: 20, t: 1 }, { name: 'Leg', l: 28, w: 2.5, t: 2.5, n: 4 }]);
  const p = planOf(r);
  ok(verifyPlan(p).length === 0, `mixed job verifies: ${verifyPlan(p).slice(0, 3).join('; ')}`);
  const boards = p.groups.flatMap((g) => g.boards);
  ok(p.totals.optimized.boards === boards.length, 'C boards = boards in the plan');
  ok(near(p.totals.optimized.lf, boards.reduce((t, b) => t + b.l / 12, 0)), 'C lineal feet = the boards');
  ok(near(p.totals.optimized.cost, boards.reduce((t, b) => t + (b.perLF! * b.l) / 12, 0)), 'C cost = the boards at their price');
  const spare = p.spares.reduce((t, x) => t + x.count, 0);
  ok(p.totals.purchase.boards === p.totals.optimized.boards + spare, 'D = C + spares');
  ok(near(p.totals.purchase.lf, p.totals.optimized.lf + p.spares.reduce((t, x) => t + x.lf, 0)), 'D lineal feet = C + spares');
  ok(spare <= p.groups.length * Math.ceil(0.1 * p.totals.optimized.lf / 8 + 1), 'spares not rounded up length by length');
  const none = planOf(r, S({ defect: 0 }));
  ok(none.totals.purchase.boards === none.totals.optimized.boards, 'no defect allowance: D = C');
  ok(near(p.estimate.cost, p.totals.optimized.cost * 1.1) && /not a quantity to buy/.test(p.estimate.note), 'E is labeled for estimating only');
  ok(p.totals.rough.bf >= p.totals.finished.bf, 'rough ≥ finished');
  ok(p.totals.yield > 0.5 && p.totals.yield <= 1, `yield is sensible (${p.totals.yield.toFixed(2)})`);
}
// 9. Mixed-width and mixed-length stock: with two widths for sale, the plan uses what fits best
{
  const two = (sp: string): StockBoard[] => [{ species: sp, t: 0.75, w: 3.5, kind: 's4s', size: '3/4 x 3-1/2', perLF: 2.45 }, { species: sp, t: 0.75, w: 7.25, kind: 's4s', size: '3/4 x 7-1/4', perLF: 4.4 }];
  const p = planOf(reqs([{ name: 'Rail', l: 30, w: 3.25, n: 2 }]), S(), two);
  ok(p.groups[0].boards.length === 1 && p.groups[0].boards[0].w === 3.5, `two 3 1/4" rails: one 1x4, not a 1x8 (got ${p.groups[0].boards.map((b) => b.size)})`);
  const q = planOf(reqs([{ name: 'Rail', l: 30, w: 3.25, n: 4 }, { name: 'Wide', l: 30, w: 6.5 }]), S(), two);
  ok(q.groups[0].boards.some((b) => b.w === 7.25) && verifyPlan(q).length === 0, 'a 6 1/2" part takes the 1x8');
}
// 10. Random-width rough stock when the species isn't on the price list
{
  const cat = catalogFor('Bubinga', undefined, defaultSolidStock);
  ok(cat.length > 0 && cat.every((b) => b.kind === 'rough'), 'unlisted species: rough random-width stock');
  const p = planOf(reqs([{ name: 'Rail', l: 30, w: 2, species: 'Bubinga', n: 3 }]), S(), (sp) => catalogFor(sp, undefined, defaultSolidStock));
  ok(verifyPlan(p).length === 0 && p.groups[0].boards.every((b) => b.kind === 'rough'), 'rough stock plan verifies');
  ok(p.warnings.some((w) => /No price/.test(w)), 'missing rough price said');
}
// 11. Full table and bench (fictional): every engineering component made, legs laminated, tops glued up
{
  const proj = sampleProject();
  const table: DiningTable = { ...newTable(), id: 'tbl_test', name: 'Test table', length: 72, width: 40, top: 1.25, species: 'White oak', legSize: 3, apron: 4 };
  const bench: DiningTable = { ...newTable(), id: 'bench_test', name: 'Test bench', kind: 'bench', length: 50, width: 15, height: 18, top: 1.125, species: 'White oak', legSize: 2, apron: 3, stretchers: 'h' } as DiningTable;
  proj.furniture = [table, bench];
  const p = solidStockPlan(proj);
  const furn = p.requirements.filter((r) => r.source === 'furniture');
  ok(furn.some((r) => /Stretcher/.test(r.name)), 'bench stretchers are in the takeoff');
  ok(furn.filter((r) => r.assembly === 'Test table' && /Leg/.test(r.name)).every((r) => r.how === 'laminate'), 'table legs laminated');
  ok(furn.filter((r) => /Top/.test(r.name)).every((r) => r.how === 'glue-up' && r.grainMatch), 'tops glued up and grain-matched');
  // Glue-up widths: the strips less 1/16" jointed off each edge make the rough panel, not 1/16" short
  for (const r of furn.filter((x) => x.glueUp)) {
    const net = blanksOf(r).reduce((t, b) => t + b.w, 0) - r.glueUp!.strips * 2 * defaultSolidStock.glueJoint;
    ok(net >= r.rough.w - 1e-6 && net < r.rough.w + 1 / 16, `${r.id}: strips net ${net}" for a ${r.rough.w}" panel`);
  }
  // Shop-made buttons: one blank per button the joinery calls for, 2-1/2" x 1-5/16" x 3/4" rough
  const btn = furn.filter((r) => r.name === 'Wood button');
  const want = [table, bench].reduce((t, x) => t + (engineer(x).fasteners.find((f) => /wood buttons/i.test(f.name))?.qty ?? 0), 0);
  ok(want > 0 && btn.length === want, `a button blank per button (${btn.length} of ${want})`);
  ok(furn.filter((r) => r.name === 'Wood button (spare)' && r.assembly === 'Spares').length === 1, 'one spare button blank for the job, listed as a spare');
  ok(btn.every((r) => r.rough.l === 2.5 && r.rough.w === 1.3125 && r.stockT === 0.75 && r.appearance === 'hidden'), 'button blanks 2-1/2 x 1-5/16 x 3/4, hidden');
  {
    const { clearNeeds } = await import('../src/model/solidStockReport');
    const b = p.groups.flatMap((g) => g.boards).find((x) => x.strips.some((st) => st.items.some((it) => /Top \(strip/.test(it.blank.label))))!;
    ok(/^Clear width needed: .+ Longest single piece .+ continuous/.test(clearNeeds(b, p.settings)), `board says its clear width and continuous length (${clearNeeds(b, p.settings)})`);
  }
  ok(verifyPlan(p).length === 0, `plan verifies with the buttons (${verifyPlan(p).join('; ')})`);
  ok(verifyPlan(p).length === 0, `table and bench verify: ${verifyPlan(p).slice(0, 3).join('; ')}`);
  ok(new Set(p.requirements.map((r) => r.id)).size === p.requirements.length, 'requirement ids are unique');
  ok(p.requirements.every((r) => !/^2x|framing/i.test(r.species)), 'framing lumber not in the hardwood plan');
  // Cabinets and furniture together: one plan, nothing counted twice
  const counted = p.groups.reduce((t, g) => t + g.boards.reduce((x, b) => x + b.strips.reduce((y, st) => y + st.items.length, 0), 0), 0);
  ok(counted === p.requirements.reduce((t, r) => t + blanksOf(r).length, 0) - p.unmakeable.length, 'every blank placed exactly once');
  const html = solidStockHtml(p, { title: 'Test plan', comparison: waterfall(proj, p) });
  ok(html.includes('<svg') && html.includes('Purchase (D)') && html.includes('Estimating allowance'), 'printable plan has diagrams, D and E');
  ok(!/undefined|NaN/.test(html), 'no undefined or NaN in the printable plan');
  ok(requirementsCsv(p).split('\n').length === p.requirements.length + 2, 'CSV has one row a requirement');
  ok(boardSvg(p.groups[0].boards[0], p.settings).startsWith('<svg'), 'board diagram is SVG');
  const wf = waterfall(proj, p);
  ok(wf.length >= 7 && wf[0].kind === 'result', 'comparison with the old calculation');
}

// A seam batten (fillet over the joint between cases) is a show part: selected stock, matched for grain
{
  const proj = sampleProject();
  const left = proj.cabinets.find((c) => c.kind === 'wall')!;
  const withSeam = { ...proj, cabinets: proj.cabinets.map((c) => (c.id === left.id ? { ...c, seamCover: { width: 1.5, thickness: 0.5 } } : c)) };
  const seams = solidStockPlan(withSeam).requirements.filter((r) => r.name === 'Seam batten');
  ok(seams.length > 0 && seams.every((r) => r.appearance === 'show'), 'seam battens are show parts');
}


// Face frame waste (owner, 2026-12-23): 10% on new quotes; a job already issued keeps the earlier 15%
{
  const fresh = sampleProject();
  ok(ffStockOf(fresh).waste === 0.1, 'new job: 10% face frame waste');
  const signed = { ...fresh, portal: { jobId: 'job-x', status: { signed: { name: 'A. Example', at: 1 } } } } as unknown as typeof fresh;
  ok(ffStockOf(signed).waste === LEGACY_FF_WASTE, 'signed job (priced before) keeps 15%');
  const published = { ...fresh, portal: { jobId: 'job-x', status: { publishedAt: 1 } } } as unknown as typeof fresh;
  ok(ffStockOf(published).waste === LEGACY_FF_WASTE, 'published job (priced before) keeps 15%');
  const contracted = { ...fresh, contract: { agreementDate: '2026-10-01' } } as unknown as typeof fresh;
  ok(ffStockOf(contracted).waste === LEGACY_FF_WASTE, 'job with an imported contract keeps 15%');
  ok(ffStockOf({ ...signed, faceFrame: { waste: 0.08 } }).waste === 0.08, 'a waste set on the job wins');
  // A new quote is stamped at 10% when opened and stays so when published and signed
  const opened = normalize(JSON.parse(JSON.stringify(fresh)));
  const later = normalize(JSON.parse(JSON.stringify({ ...opened, portal: { jobId: 'job-y', status: { publishedAt: Date.now(), signed: { name: 'A. Example', at: Date.now() } } } })));
  ok(opened.quote?.calc?.ffWaste === 2 && ffStockOf(later).waste === 0.1, 'new quote: 10% from draft through signature');
  // A job that had already gone out, opened for the first time now, is stamped 15%
  const oldJob = normalize(JSON.parse(JSON.stringify({ ...fresh, portal: { jobId: 'job-z', status: { publishedAt: Date.UTC(2026, 10, 1) } } })));
  ok(oldJob.quote?.calc?.ffWaste === 1 && ffStockOf(oldJob).waste === LEGACY_FF_WASTE, 'job already out: stamped 15%');
}

// 12. Boards already bought (fictional): planned in their own thickness only, cut with end trim, never counted twice
{
  const proj = sampleProject();
  const table: DiningTable = { ...newTable(), id: 'tbl_b', name: 'Test table', length: 72, width: 40, top: 1.25, species: 'White oak', legSize: 3, apron: 4 };
  proj.furniture = [table];
  const wide = { species: 'White oak', t: 1.25, w: 9.25, l: 168, qty: 1, label: '1-1/4 x 9-1/4', bought: true };
  const p = solidStockPlan(proj, { inventory: [wide] });
  const uses = p.groups.flatMap((g) => g.boards.filter((b) => b.kind === 'inventory').map((b) => ({ t: g.t, b })));
  ok(uses.length <= 1, `one bought board is used at most once across thickness groups (used ${uses.length}×)`);
  ok(uses.every((u) => Math.abs(u.t - 1.25) < 1e-6), 'a bought board is cut only for its own thickness');
  ok(uses.every((u) => u.b.strips.every((st) => st.items.every((it) => it.x >= p.settings.endTrim - 1e-6 && it.x + it.blank.l <= u.b.l - p.settings.endTrim + 1e-6))), 'a bought board keeps its end trim');
}

// 13. A wood top kept at the thickness bought: no flattening allowance, so it plans from that stock
{
  const { solidSources } = await import('../src/model/solidStock');
  const p0 = normalize(sampleProject());
  const base = p0.cabinets.find((c) => c.kind === 'base')!;
  const withTop = (asBought: boolean) => ({ ...p0, cabinets: [{ ...base, countertop: true, topKind: 'wood' as const, topThickness: 1.25, topAsBought: asBought }] });
  const top = (asBought: boolean) => solidSources(withTop(asBought)).requirements.find((r) => r.origin === 'top')!;
  ok(top(false).stockT > 1.25 || !!top(false).lamination, 'a glued 1-1/4" top normally needs thicker stock to flatten');
  ok(near(top(true).stockT, 1.25) && !top(true).lamination, 'as bought: a 1-1/4" top plans from 1-1/4" stock');
  ok(top(true).allowances.some((a) => /as bought/.test(a.label)) && !top(true).allowances.some((a) => /flatten/.test(a.label)), 'as bought: says so, no flattening allowance');
}

console.log(`solid stock: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
