// Meeting notes and sketches kept with the visit; the separate toe kick base on 2x4 sleepers (owner, 2026-12-27).
import { newVisit, visitHasWork, visitsDoc } from '../src/model/meeting';
import { sampleProject } from '../src/model/defaults';
import { buildParts } from '../src/model/parts';
import { cabinetCallouts } from '../src/drawings/notes';
import type { Cabinet } from '../src/model/types';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const v = newVisit('v1');
ok(!visitHasWork(v), 'an empty visit has nothing in it');
ok(visitHasWork({ ...v, notes: 'Sink wall 92 1/2' }), 'notes count as work');
ok(visitHasWork({ ...v, pages: [[{ kind: 'text', x: 1, y: 1, text: 'window', size: 17 }]] }), 'a drawn page counts as work');
ok(!visitHasWork({ ...v, pages: [[], []] }), 'blank pages do not');
ok(visitsDoc([{ ...v, pages: [[{ kind: 'line', a: [0, 0], b: [1, 1], width: 2 }], []] }]).some((l) => /Sketch: 1 page, kept in the design file/.test(l)), 'the client sheet says a sketch is kept in the design file');

const p = sampleProject();
const base = p.cabinets.find((c) => c.kind === 'base') as Cabinet;
const s = p.settings;
const plain: Cabinet = { ...base, base: { style: 'kick', height: 4, build: 'faceframe', shape: 'straight', rise: 0, foot: 0, separate: true } };
const sl: Cabinet = { ...plain, base: { ...plain.base!, sleepers: true } };
const skin = (c: Cabinet) => buildParts(c, s).find((x) => x.role === 'toekick')!;
const rail = (c: Cabinet) => buildParts(c, s).find((x) => /Toe kick base, front rail/.test(x.name));
const kick = rail(plain)!.width;
ok(!!rail(plain) && !buildParts(plain, s).some((x) => /sleeper/.test(x.name)), 'a plain separate base has no sleepers');
ok(Math.abs(rail(sl)!.width - (kick - 2)) < 1e-9, 'on sleepers the ladder is 1-1/2" (2x4) + 1/2" (shims) shorter');
ok(rail(sl)!.boxes![0].min[1] === 2, 'and sits on the shims over the sleepers');
ok(/shim/.test(rail(sl)!.note ?? '') && /rip it to that/.test(skin(sl).note ?? '') && !/rip it/.test(skin(plain).note ?? ''), 'shim and fit-the-skin notes only on sleepers');
const sleepers = buildParts(sl, s).filter((x) => /2x4 sleeper/.test(x.name));
ok(sleepers.length === 2 && sleepers.every((x) => x.species === '2x framing' && x.thickness === 1.5 && x.width === 3.5), 'two 2x4 sleepers, front and back, as framing lumber');
ok(!/cut the carpet back/.test(rail(sl)!.note ?? '') && /cut the carpet back/.test(rail(plain)!.note ?? ''), 'the carpet note only where the carpet is cut back');
ok(skin(sl).width === skin(plain).width, 'the toe kick skin still covers the full kick');
const note = cabinetCallouts({ ...p, cabinets: [sl] }, sl).map((n) => n.text).join(' | ');
ok(/2x4 sleepers/.test(note), 'the drawing note says sleepers');
console.log(`meeting & base: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
