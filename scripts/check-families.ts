// Manufacturing families (owner, 2026-12-28): identical cabinets share a drawing (A); the same
// construction with different sizes or handing shares a drawing with a schedule (B); anything
// built or machined differently is its own family (C). Fictional cabinets only.
import { sampleProject, presets, cabinetFromPreset } from '../src/model/defaults';
import { cabinetFamilies, familyOf } from '../src/model/families';
import type { Cabinet, Project } from '../src/model/types';
import { shopSet, drawingsOf } from '../src/drawings/sheets';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

// One wall of 2-door bases, touching wall to wall, so every case has the same neighbours' kind
function run(widths: number[], patch: (i: number, c: Cabinet) => Partial<Cabinet> = () => ({})): Project {
  const p = sampleProject();
  const pre = presets.find((x) => x.id === 'base-1dr2')!;
  const cabs: Cabinet[] = [];
  let x = 0;
  widths.forEach((w, i) => {
    const c = { ...cabinetFromPreset(pre, 'back', x, cabs), width: w, name: `B${i + 1}` } as Cabinet;
    cabs.push({ ...c, ...patch(i, c) });
    x += w;
  });
  return { ...p, room: { ...p.room, width: x }, cabinets: cabs };
}
const fam = (p: Project, name: string) => familyOf(cabinetFamilies(p), p.cabinets.find((c) => c.name === name)!.id)!;

// Six equal cases: the four in the middle are identical (A); the two at the walls may differ by their ends
const same = run([30, 30, 30, 30, 30, 30]);
const fs = cabinetFamilies(same);
ok(fs.length === 1, `one family for one construction (got ${fs.length})`);
const mid = fam(same, 'B3');
ok(['B2', 'B3', 'B4', 'B5'].every((n) => mid.variant.names.includes(n)), `B2–B5 are one identical variant (${mid.variant.names})`);
ok(mid.exceptions.length === 0, 'the typical variant has no exceptions');

for (const [d, label] of [[1 / 32, '1/32'], [1 / 16, '1/16'], [1 / 8, '1/8']] as const) {
  const p = run([30, 30, 30 - d, 30, 30, 30]);
  const f = fam(p, 'B3');
  ok(f.family.key === fam(p, 'B4').family.key, `${label}" narrower stays in the family (B)`);
  ok(!f.variant.names.includes('B4') && f.variant.names.length === 1, `${label}" narrower is its own variant`);
  const w = f.exceptions.find((e) => e.what === 'width');
  ok(!!w && Math.abs(w.delta! + d) < 1e-9 && w.text.includes('NARROWER') && w.text.includes(label), `${label}" narrower is flagged in words (${w?.text})`);
  ok(f.exceptions.some((e) => e.what === 'part' && /rail|Bottom|shelf/i.test(e.text)), `${label}": the parts that change are named (${f.exceptions.map((e) => e.text).join('; ')})`);
}

// A different shelf count is different construction (C): its own family
const shelves = run([30, 30, 30, 30, 30, 30], (i, c) => (i === 2 ? { rows: c.rows.map((r) => ({ ...r, shelves: (r.shelves ?? 1) + 1 })) } : {}));
ok(fam(shelves, 'B3').family.key !== fam(shelves, 'B4').family.key, 'an extra shelf is a different family (C)');
ok(cabinetFamilies(shelves).filter((f) => f.kind === 'base').every((f, i, a) => a.length === 1 || /\d$/.test(f.key)), 'two base families are numbered');

// Different material (plywood override) is different construction
const ply = run([30, 30, 30, 30, 30, 30], (i) => (i === 2 ? { overrides: { doorStyleId: 'boston' } } : {}));
ok(fam(ply, 'B3').family.key !== fam(ply, 'B4').family.key, 'a different door style is a different family');

// Same construction, taller: B with a height exception
const tall = run([30, 30, 30, 30, 30, 30], (i, c) => (i === 2 ? { height: c.height + 1 / 16 } : {}));
const t = fam(tall, 'B3');
ok(t.family.key === fam(tall, 'B4').family.key && t.exceptions.some((e) => e.what === 'height' && /TALLER/.test(e.text)), '1/16" taller: same family, flagged taller');

// Appearance alone never groups: two cases with the same width and different depths differ
const deep = run([30, 30, 30, 30, 30, 30], (i, c) => (i === 2 ? { depth: c.depth - 1 / 32 } : {}));
ok(fam(deep, 'B3').variant.names.length === 1 && fam(deep, 'B3').exceptions.some((e) => e.what === 'depth'), '1/32" shallower is its own variant, flagged');

// Wall-end cases with a wider, scribed stile on opposite sides are mirror images of each other
const ends = run([30, 30, 30, 30, 30, 30], (i) => (i === 0 ? { stileLeftWidth: 2.5, scribeLeft: 0.5 } : i === 5 ? { stileRightWidth: 2.5, scribeRight: 0.5 } : {}));
const e1 = fam(ends, 'B1'), e6 = fam(ends, 'B6');
ok(e1.family.key === e6.family.key && e1.variant !== e6.variant, 'the two wall-end cases share the family, not the variant');
ok(e1.exceptions.some((e) => e.what === 'mirror' && /B6/.test(e.text)) && e1.exceptions.some((e) => e.what === 'stiles'), `the wall ends are flagged as mirror images with their stiles (${e1.exceptions.map((e) => e.text).join('; ')})`);

// The sample kitchen: every cabinet lands in exactly one variant
const sk = sampleProject();
const all = cabinetFamilies(sk).flatMap((f) => f.variants.flatMap((v) => v.ids));
ok(all.length === sk.cabinets.length && new Set(all).size === all.length, 'every cabinet is in exactly one variant');
// Shop drawings by family (P6): the typical build gets the full set; another size, one sheet with its own
// drawings and only the parts that differ; a mirror image goes on its partner's sheet
{
  const d = drawingsOf(run([30, 30, 30, 30, 30, 30]));
  const sizes = run([30, 30, 30 - 1 / 16, 30, 30, 30]);
  const fam = shopSet(sizes, d), det = shopSet(sizes, { ...d, shopLayout: 'cabinet' });
  const v = fam.find((x) => /^B3 \(family F-B\)$/.test(x.title));
  ok(!!v, `the 1/16" narrower case has a variant sheet (${fam.map((x) => x.title).join(' | ')})`);
  ok(fam.length < det.length, `fewer sheets by family (${fam.length} vs ${det.length})`);
  ok(!!v && v.svg.includes('NARROWER') && v.svg.includes('class="x"'), 'the variant sheet says NARROWER, in bold');
  ok(!!v && v.svg.includes('FACE FRAME') && v.svg.includes('FRONT ELEVATION'), 'its own face frame and front elevation');
  ok(!!v && v.svg.includes('Bottom') && !v.svg.includes('>Left side<'), 'lists the bottom (narrower) and not the sides (unchanged)');
  const lead = fam.find((x) => /shop drawing$/.test(x.title) && x.svg.includes('Family F-B: typical build'));
  ok(!!lead && lead.svg.includes(`B3 on ${v?.number}`), 'the typical set points to the variant sheet');
  ok(!fam.some((x) => x.svg.includes('%%FAMVARIANTS%%')), 'no placeholder left');
  // Mirror ends: one sheet for both
  const ends = run([30, 30, 30, 30], (i) => (i === 0 ? { stileLeftWidth: 2.5, scribeLeft: 0.5 } : i === 3 ? { stileRightWidth: 2.5, scribeRight: 0.5 } : {}));
  const ef = shopSet(ends, drawingsOf(ends));
  const both = ef.filter((x) => /family F-B/.test(x.title));
  ok(both.length === 1 && /B1 \/ B4|B4 \/ B1/.test(both[0].title) && both[0].svg.includes('Mirror image of'), `the mirror pair shares one sheet (${ef.map((x) => x.title).join(' | ')})`);
  // A family of one variant, or a different construction, keeps its own full set
  const shelf = run([30, 30, 30], (i, c) => (i === 1 ? { rows: c.rows.map((r) => ({ ...r, shelves: (r as { shelves?: number }).shelves != null ? (r as { shelves: number }).shelves + 1 : 2 })) } as Partial<Cabinet> : {}));
  const ss = shopSet(shelf, drawingsOf(shelf));
  ok(!ss.some((x) => /\(family /.test(x.title) && /\bB2\b/.test(x.title)) && ss.some((x) => x.title === 'B2 shop drawing'), `the extra-shelf case has its own full set, not a variant sheet (${ss.map((x) => x.title).join(' | ')})`);
}
console.log(`families: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
