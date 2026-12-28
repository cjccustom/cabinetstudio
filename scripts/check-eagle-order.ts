// Eagle door requests and the hardware order (owner's order check, 2026-12-28; CS-670 to CS-672).
// Fictional cabinets only: a run of 2-door bases, one of them sized so its doors are off Eagle's
// 1/16" grid, the way a scribed run can make them.
import { sampleProject, presets, cabinetFromPreset } from '../src/model/defaults';
import { eagleRequests, requestText, EAGLE_GRID } from '../src/model/eagleRequest';
import { hardwareOrder, hardwareText } from '../src/model/hardware';
import { requirements } from '../src/model/procurement';
import { doorSwings } from '../src/model/doorSwing';
import type { Cabinet, Project } from '../src/model/types';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

function run(widths: number[]): Project {
  const p = sampleProject();
  const pre = presets.find((x) => x.id === 'base-1dr2')!;
  const cabs: Cabinet[] = [];
  let x = 0;
  widths.forEach((w, i) => { cabs.push({ ...cabinetFromPreset(pre, 'back', x, cabs), width: w, name: `B${i + 1}` } as Cabinet); x += w; });
  return { ...p, room: { ...p.room, width: x }, cabinets: cabs };
}
const doors = (p: Project) => eagleRequests(p).find((r) => r.kind === 'doors')!;
// Eagle's lines are in decimals to 3 places
const offGrid = (v: number) => Math.abs(v / EAGLE_GRID - Math.round(v / EAGLE_GRID)) > 0.01;
const num = (s: string | number) => parseFloat(String(s));

// On the grid: no quote-only flag, every door's hinge side and cups listed
const even = run([30, 30, 30]);
const r0 = doors(even);
ok(r0.lines.every((l) => !offGrid(num(l[3]))), `30" bases have doors on the 1/16" grid (${r0.lines.map((l) => l[3])})`);
ok(r0.quoteOnly.length === 0, 'on the grid: not quote only');
ok(r0.columns.includes('Hinge side') && r0.columns.includes('Cups from bottom'), `hinge side and cup columns (${r0.columns})`);
const iSide = r0.columns.indexOf('Hinge side'), iCups = r0.columns.indexOf('Cups from bottom');
ok(r0.lines.every((l) => /\d+ left/.test(String(l[iSide])) && /\d+ right/.test(String(l[iSide]))), `pairs: left and right counted per line (${r0.lines.map((l) => l[iSide])})`);
ok(r0.extra.every((x) => x.left === x.right && x.left + x.right === Number(r0.lines[r0.extra.indexOf(x)][2])), 'left + right = quantity on each line');
ok(r0.lines.every((l) => String(l[iCups]).startsWith('3"')), `cups 3" from the door ends (${r0.lines.map((l) => l[iCups])})`);
ok(r0.confirm.some((c) => /Confirm with Eagle that .* suits the hinges/.test(c)), 'the boring is to be confirmed against the hinge part');

// 1/32" narrower case: each door 1/64" narrower, off the grid
// A case 1/32" narrower makes each door 1/64" narrower (off the grid); 1/8" narrower makes each 1/16" narrower (on it)
for (const d of [1 / 32, 1 / 8]) {
  const p = run([30, 30 - d, 30]);
  const r = doors(p);
  const bad = r.lines.filter((l) => offGrid(num(l[3])));
  const want = d === 1 / 32;
  ok(bad.length === (want ? 1 : 0), `${d === 1 / 32 ? '1/32' : '1/8'}" narrower case: ${want ? 'one line' : 'no line'} off the grid (${r.lines.map((l) => l[3])})`);
  ok((r.quoteOnly.length > 0) === want, `${want ? 'quote only' : 'orderable'} when ${want ? 'off' : 'on'} the grid`);
  if (want) {
    const t = r.quoteOnly.join(' ');
    ok(/finer than Eagle's 1\/16" order grid: quote only/.test(t), 'says why it is quote only');
    ok(/pairs with a 1\/8" gap/.test(t) && /both at .* leaves/.test(t) && /one of each leaves/.test(t), `gives the pair gap rounded up, down and one of each (${t.slice(0, 400)})`);
    ok(/No order until the exact sizes are agreed in writing/.test(t), 'no order until agreed in writing');
    const text = requestText('Test', r);
    ok(text.includes('QUOTE REQUEST - NOT AN ORDER') && text.includes('QUOTE ONLY:'), 'the pasted text says quote only');
  }
}
// The owner's numbers: 14-29/32" doors with a 1/8" gap. Up to 14-15/16: 1/16" gap, gone at +1/32" a door; down to 14-7/8: 3/16"
{
  // Find a case width whose doors come out at x-29/32
  const base = doors(run([30]));
  const w0 = num(base.lines[0][3]);
  const p = run([30 + 2 * (Math.floor(w0) + 29 / 32 - w0)]);
  const r = doors(p);
  ok(Math.abs(num(r.lines[0][3]) % 1 - 29 / 32) < 1e-3, `fixture doors end in 29/32 (${r.lines[0][3]})`);
  const t = r.quoteOnly.join(' ');
  ok(/ 15\/16" leaves 1\/16"/.test(t), `rounded up: 1/16" gap (${t.slice(0, 600)})`);
  ok(/ 7\/8" leaves 3\/16"/.test(t), 'rounded down: 3/16" gap');
  ok(/one of each leaves 1\/8" with the doors 1\/16" different/.test(t), 'one of each: 1/8" gap, doors 1/16" different');
  // Owner, 2026-12-28: Eagle's tolerance is ±1/16" a door, which the hinges' side adjustment takes up
  ok(/±1\/16" a door is taken up with the hinges' side adjustment/.test(t), 'says the hinges take up the tolerance');
}

// Restrictors: drawn on the shop drawings, so they go on the order (CS-671). Two bases wall to wall:
// each end door hits its wall just past square and gets one.
const pr = run([30, 30]);
const withR: Project = { ...pr, settings: { ...pr.settings, doorOverlay: 0.5 } };
const swings = doorSwings(withR).filter((d) => d.fix === 'restrictor').length;
const hw = hardwareOrder(withR);
ok(swings === 2, `fixture: two doors need restrictors (${swings})`);
ok(hw.restrictors.length === 2 && hw.restrictors.every((t) => /^B[12] (left|right)-hinged door$/.test(t)), `both on the hardware order, by cabinet and door (${hw.restrictors})`);
ok(hardwareText('Test', hw).includes('ALSO ORDER: 2 hinge opening restrictors'), 'the order text lists them');
const wwe = requirements(withR, 0).find((x) => x.supplier === 'Woodworker Express');
ok(!!wwe && wwe.items.some((i) => i.key === 'wwe:restrictor' && i.qty === 2), 'the draft purchase has a restrictor line');
ok(hardwareOrder(run([30, 30, 30])).restrictors.length === doorSwings(run([30, 30, 30])).filter((d) => d.fix === 'restrictor').length, 'any run: restrictors ordered = restrictors drawn');
const sample = sampleProject();
const sHw = hardwareOrder(sample);
const sSw = doorSwings(sample).filter((d) => d.fix === 'restrictor').length;
ok(sHw.restrictors.length === sSw, `sample kitchen: restrictors ordered = restrictors drawn (${sHw.restrictors.length} / ${sSw})`);
export { };
console.log(`eagle order: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
