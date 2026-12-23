// The back plywood check (1/2" backs or backs from the case plywood), on fictional projects.
// npm run check:back-sheets
import { sampleProject } from '../src/model/defaults';
import { backAdvice, LOW_YIELD } from '../src/model/backSheets';
import { designParts, defaultCutlist } from '../src/model/cutlist';
import type { Project } from '../src/model/types';

let pass = 0, fail = 0;
const ok = (cond: unknown, what: string) => { if (cond) pass++; else { fail++; console.log('FAIL', what); } };
const withSettings = (p: Project, o: Partial<Project['settings']>): Project => ({ ...p, settings: { ...p.settings, ...o } });

const base = sampleProject();
const a = backAdvice(base);
console.log(`sample: ${a.verdict}; ${a.text}`);
ok(a.backMaterial.startsWith('1/2"') && a.altMaterial.startsWith('3/4"'), 'compares the 1/2" back plywood with the 3/4" case plywood');
ok(a.current.backSheets > 0 && a.current.backYield > 0 && a.current.backYield <= 1, 'yield of the back plywood is a share of what is bought');
ok(a.alt != null && a.depthLoss === 0.25, 'the thicker back costs 1/4" of depth');
ok(a.text.length > 20, 'gives a sentence');

// Advice only: the project is not changed
const before = JSON.stringify(base);
backAdvice(base);
ok(JSON.stringify(base) === before, 'the check does not change the project');

// With the switch, the backs come out of the 3/4" plywood and the 1/2" backs are gone
{
  const alt = withSettings(base, { backThickness: base.settings.boxThickness });
  const backs = designParts(alt, defaultCutlist(alt)).filter((d) => /back/i.test(d.name) && !/toe/i.test(d.name));
  ok(backs.length > 0 && backs.every((d) => d.material.startsWith('3/4"')), 'backs move to the case plywood');
}

// Already from the case plywood: nothing to say
{
  const same = backAdvice(withSettings(base, { backThickness: base.settings.boxThickness }));
  ok(same.verdict === 'none', 'no advice when the backs are already 3/4"');
}

// Priced sheets: the verdict follows the money
{
  const priced = (half: number, three: number): Project => ({ ...base, sheetPrices: { [a.backMaterial]: half, [a.altMaterial]: three }, cutlist: undefined });
  const cheapThree = backAdvice(priced(80, 10));
  ok(cheapThree.verdict === 'switch' && (cheapThree.saving ?? 0) > 0, `cheap 3/4" sheets: switch (${cheapThree.verdict}, ${cheapThree.saving})`);
  const dearThree = backAdvice(priced(10, 400));
  ok(dearThree.verdict !== 'switch' && (dearThree.saving ?? 0) < 0, `dear 3/4" sheets: keep the 1/2" (${dearThree.verdict})`);
  ok(dearThree.verdict !== 'low-yield' || dearThree.current.backYield < LOW_YIELD, 'low yield only below the threshold');
}

// No cabinets: nothing in 1/2"
{
  const empty = backAdvice({ ...base, cabinets: [] });
  ok(empty.verdict === 'none', 'an empty design has no advice');
}

console.log(`back sheets: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
