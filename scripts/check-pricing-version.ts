// CS-611: the furniture calculation a job is priced with is kept on the job and stays the same for its
// whole life. A new job is followed through its life (drafted, published, signed, moved into production,
// a change order approved, saved and reopened at each step). A job that was already priced before exact
// components is followed the same way, and then moved on by the owner's one control. Expected outcomes are
// stated here: a job priced with exact components stays so; a job priced before keeps that; only the owner
// changes it; the signed agreement's figures are never touched.   npm run check:pricing-version
import { caseEstimate, newCase } from '../src/model/casePiece';
import { bedEstimate, newBed } from '../src/model/bed';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { calcOf, furnitureCalcFor, priceQuote, toCurrentCalc } from '../src/model/quote';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const reopen = (p: Project) => normalize(JSON.parse(JSON.stringify(p)) as Project);
const dresser = { ...newCase('dresser'), id: 'case-cs611', name: 'Dresser', grade: 'solid' as const, species: 'Walnut', finish: 'oil' as const };
const bed = { ...newBed(), id: 'bed-cs611', name: 'Bed', drawers: 2, drawerSides: 'both' as const };
const withFurniture = (p: Project): Project => ({ ...p, cases: [dresser], beds: [bed] } as Project);
/** The furniture's estimate (materials and hours) and the job's total, as one string to compare. */
const priced = (p: Project) => JSON.stringify([caseEstimate(dresser, p), bedEstimate(bed, p), priceQuote(p).total]);
type St = NonNullable<NonNullable<Project['portal']>['status']>;
const status = (p: Project, s: Partial<St>): Project => ({ ...p, portal: { jobId: 'job-cs611', ...p.portal, status: { ...p.portal?.status, ...s } as St } } as Project);
const signedAgreement = { at: 3, name: 'Ann Example', total: 12345, deposit: 3700 };
const lifecycle = (start: Project): [string, Project][] => {
  const published = status(start, { publishedAt: 2, version: 1 } as Partial<St>);
  const signed = status(published, { signed: signedAgreement } as Partial<St>);
  const production = { ...signed, dropbox: { id: 'id', path: '/Jobs/Example', stage: 'progress' } } as Project;
  const changed = status(production, { change_orders: [{ id: 'co1', number: 1, title: 'Add a mirror', lines: [{ label: 'Mirror', amount: 400 }], amount: 400, days: null, note: null, billing: 'final', publishedAt: 4, url: '', approved: { name: 'Ann Example', at: 5 }, declined: null, voided: null, invoiceId: null }] } as Partial<St>);
  return [['published', published], ['signed', signed], ['in production', production], ['after an approved change order', changed]];
};

// A new job: priced with exact components (2) from the start, and kept so
{
  const draft = withFurniture(normalize(sampleProject()));
  eq('new job: stamped with exact components when created', draft.quote?.calc?.furniture, 2);
  const before = priced(draft);
  for (const [when, p] of lifecycle(draft)) {
    eq(`new job ${when}: still exact components`, furnitureCalcFor(p), 2);
    eq(`…the same furniture estimate and total`, priced(p), before);
    eq(`…saved and reopened: the same`, `${reopen(p).quote?.calc?.furniture} ${priced(reopen(p)) === before}`, '2 true');
  }
  // The defect CS-611 fixes: without the stamp, signing or production flipped a new job to the earlier calculation
  const unstamped = { ...lifecycle(draft)[1][1], quote: { ...draft.quote, calc: undefined } } as Project;
  eq('…(an unstamped signed job would be read as priced before: the stamp is what keeps it)', furnitureCalcFor(unstamped), 1);
}

// A job priced before exact components (already published or signed when first opened here): 1, and kept so
{
  const old = withFurniture(sampleProject());
  for (const [label, p0] of [['published before', status(old, { publishedAt: 2, version: 1 } as Partial<St>)], ['signed before', status(old, { publishedAt: 2, signed: signedAgreement } as Partial<St>)], ['moved on from To quote before', { ...old, dropbox: { id: 'id', path: '/x', stage: 'sold' } } as Project]] as [string, Project][]) {
    const opened = normalize(p0);
    eq(`job ${label}: kept on the earlier calculation when first opened`, opened.quote?.calc?.furniture, 1);
    const before = priced(opened);
    for (const [when, p] of lifecycle(opened)) eq(`…${when}: still the earlier calculation, the same estimate`, `${furnitureCalcFor(p)} ${priced(p) === before} ${furnitureCalcFor(reopen(p))}`, '1 true 1');
  }
  // The earlier calculation really is the earlier one: five drawer boxes at the largest front's size
  const opened = normalize(status(old, { signed: signedAgreement } as Partial<St>));
  const exact = toCurrentCalc(opened, 'furniture', 'caseFinish');
  eq('…its dresser estimate differs from the exact one (the drawer boxes)', caseEstimate(dresser, opened).materials.find((m) => m.label.startsWith('Drawer boxes'))!.cost > caseEstimate(dresser, exact).materials.find((m) => m.label.startsWith('Drawer boxes'))!.cost, true);
  // The owner's control (Quote: furniture) moves it on; that's kept; the signed agreement's figures aren't touched
  eq('owner moves it to exact components: kept through a reopen', `${furnitureCalcFor(exact)} ${reopen(exact).quote?.calc?.furniture}`, '2 2');
  eq('…the signed agreement is unchanged', JSON.stringify(reopen(exact).portal?.status?.signed), JSON.stringify(signedAgreement));
  eq('…a later change order keeps it on exact components', furnitureCalcFor(lifecycle(exact)[3][1]), 2);
}

// All three calculations: each kept through the job's life
{
  const all = (p: Project) => (['paint', 'caseFinish', 'furniture'] as const).map((k) => calcOf(p, k)).join('');
  eq('new job: paint, case finish and furniture all current (2, 2, 2)', all(withFurniture(normalize(sampleProject()))), '222');
  eq('job published before all three changes: 1, 1, 1', all(normalize(status(withFurniture(sampleProject()), { publishedAt: Date.UTC(2026, 10, 1), version: 1 } as Partial<St>))), '111');
  // Published after the paint and case finish changes (deployed), before exact furniture components: 2, 2, 1
  const between = normalize(status(withFurniture(sampleProject()), { publishedAt: Date.UTC(2026, 10, 25), version: 1 } as Partial<St>));
  eq('job published between the changes: 2, 2, 1', all(between), '221');
  const est = priced(between);
  for (const [when, p] of lifecycle(between).slice(1)) eq(`…${when}: still 2, 2, 1 and the same estimate and total (signing used to flip paint and case finish to the earlier ones)`, `${all(p)} ${priced(p) === est}`, '221 true');
  const old111 = normalize(status(withFurniture(sampleProject()), { publishedAt: Date.UTC(2026, 10, 1), version: 1 } as Partial<St>));
  eq('the owner moves the paint alone to current: case finish and furniture stay earlier', all(toCurrentCalc(old111, 'paint')), '211');
}

// A stamp already on a job is never rewritten by opening it
eq('a stamped job keeps its stamp when reopened, whatever its status', `${normalize({ ...sampleProject(), quote: { calc: { paint: 1, caseFinish: 1, furniture: 1 } } } as unknown as Project).quote?.calc?.furniture} ${normalize(status({ ...sampleProject(), quote: { calc: { paint: 2, caseFinish: 2, furniture: 2 } } } as unknown as Project, { signed: signedAgreement } as Partial<St>)).quote?.calc?.furniture}`, '1 2');

console.log(`check:pricing-version ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
