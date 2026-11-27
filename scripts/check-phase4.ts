// Phase 4: alternative pricing, released versus on-screen design, assemblies after single edits,
// materials after a resize; then the business, money, portal, procurement and scheduling records as
// they're added. Sample kitchen and synthetic records only.   npm run check:phase4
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

export function report() {
  console.log(failed ? `${failed} of ${failed + passed} phase 4 checks FAILED` : `All ${passed} phase 4 checks passed`);
  if (failed) process.exit(1);
}
report();
