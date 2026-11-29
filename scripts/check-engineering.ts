// Engineering verification (work package 6.2). Expected values are worked out by hand from the inputs and
// the stated rules, not from the code under test:
//   CS-612 furniture drawer boxes sized for the chosen slide and drawer-side thickness, with the shop's
//          verified deductions (eagle.ts slides, from Eagle's measuring instructions): Tandem 5/8 off the width
//          with 1/2" sides, 3/8 with 5/8" sides, 13/16 off the height, lengths 9–21 by 3; side mount 1-1/16 off
//          the width either way, 1/2 off the height, lengths 10–24 by 2; 1/2" rear clearance; floored to 1/16
//   CS-615 five-piece drawer fronts carry their knob and pull holes, on the part each passes through
//   CS-616 a countertop's overhang measured from the face of the fronts below it (inset: the face frame)
//   assembly resizing: widths in sixteenths that add up exactly, equal groups and mirrored pairs kept, the
//          resized cabinets' panels and face frames following their new widths
// Fictional data only.   npm run check:engineering
import { caseEstimate, newCase, type CasePiece } from '../src/model/casePiece';
import { newBed } from '../src/model/bed';
import { bedConstruction, caseConstruction, type Construction } from '../src/model/pieceConstruction';
import { engineerCase } from '../src/model/pieceEngineering';
import { buildParts } from '../src/model/parts';
import { cabinetFromPreset, presets, sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { makeAssembly, resized } from '../src/model/assembly';
import { mudroom102 } from './review/samples';
import type { Cabinet, Project, WallId } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const of = (k: Construction, name: string) => k.components.filter((c) => c.name === name).map((c) => `${c.qty}×${r4(c.l)}×${r4(c.w)}×${r4(c.t)}`).join(' + ');
const p: Project = normalize(sampleProject());
const place = (list: [string, WallId, number, Partial<Cabinet>?][]): Cabinet[] => { const cabs: Cabinet[] = []; for (const [id, wall, off, patch] of list) cabs.push({ ...cabinetFromPreset(presets.find((x) => x.id === id)!, wall, off, cabs), ...(patch ?? {}) }); return cabs; };

// ---------- CS-612: drawer boxes from the chosen slide ----------
{
  // Dresser (overlay): clear openings top row 28.125 × 5.875, middle rows 57 × 6.7917, bottom row 57 × 6.4167; clear depth 19.25 − 3/4 − 1/4 back = 18.25 (paint grade, plywood back)
  const d: CasePiece = newCase('dresser');
  const box = (c: CasePiece) => of(caseConstruction(c), 'Drawer box (Eagle dovetail, purchased)');
  // Side mount (the overlay default): 28.125 − 1-1/16 = 27.0625, 5.875 − 1/2 = 5.375; 57 − 1-1/16 = 55.9375; 6.7917 − 1/2 → 6.25; 6.4167 − 1/2 → 5.875; length: 18.25 − 1/2 = 17.75 → 16
  eq('CS-612 side mount, 1/2" sides (overlay default)', box(d), '2×27.0625×5.375×16 + 2×55.9375×6.25×16 + 1×55.9375×5.875×16');
  // Tandem, 1/2" sides: 28.125 − 5/8 = 27.5, 5.875 − 13/16 = 5.0625; 57 − 5/8 = 56.375; 6.7917 − 13/16 → 5.9375 (5.979 floored); 6.4167 − 13/16 → 5.5625 (5.604 floored); length 17.75 → 15
  eq('CS-612 Tandem, 1/2" sides: a different deduction from side mount', box({ ...d, slide: 'tandem' }), '2×27.5×5.0625×15 + 2×56.375×5.9375×15 + 1×56.375×5.5625×15');
  // Tandem, 5/8" sides: 3/8 off the width (28.125 → 27.75, 57 → 56.625); heights as above
  eq('CS-612 Tandem, 5/8" sides: 3/8 off the width', box({ ...d, slide: 'tandem', drawerSide: 0.625 }), '2×27.75×5.0625×15 + 2×56.625×5.9375×15 + 1×56.625×5.5625×15');
  // Side mount with 5/8" sides: still 1-1/16 (the slide's own space, whatever the side)
  eq('CS-612 side mount, 5/8" sides: still 1-1/16 off the width', box({ ...d, drawerSide: 0.625 }), box(d));
  // Shop-made boxes take the side thickness chosen: 5/8 rabbeted (front and back 2 × (5/8 − 1/4) shorter than the box)
  const rb = caseConstruction({ ...d, drawerJoinery: 'rabbet-pinned', drawerSide: 0.625 });
  eq('CS-612 shop-made boxes in 5/8" stock: sides 5/8 thick, front and back 3/4 shorter than the box', `${of(rb, 'Drawer box side').split(' + ')[0]} | ${of(rb, 'Drawer box front and back').split(' + ')[0]}`, `4×16×5.375×0.625 | 4×${r4(27.0625 - 0.75)}×5.375×0.625`);
  // Inset: Tandem by default, from the face-frame opening
  eq('CS-612 inset fronts default to Tandem', engineerCase({ ...d, fronts: 'inset' }, p).fasteners.find((f) => f.name === 'Drawer slides (pairs)')?.spec.startsWith('Blum Tandem (undermount), 15"'), true);
  eq('…the schedule names the slide and length the boxes are sized for', engineerCase(d, p).fasteners.find((f) => f.name === 'Drawer slides (pairs)')?.spec, 'Side mount, 16", full-extension soft-close');
  eq('…the bought box says what it’s for and how it’s notched', caseConstruction({ ...d, slide: 'tandem' }).components.find((c) => c.name === 'Drawer box (Eagle dovetail, purchased)')!.machining.join(' | '), 'order 27 1/2" W × 5 1/16" H × 15" D, for Blum Tandem (undermount) | 1 3/8" notch, bored for Tandem');
  // The selling estimate is the standards': unchanged by the slide chosen
  eq('…the selling estimate doesn’t change with the slide', JSON.stringify(caseEstimate({ ...d, slide: 'tandem', drawerSide: 0.625 }, p)), JSON.stringify(caseEstimate(d, p)));
  // A shallow case: no slide length fits, and it's said
  const shallow = caseConstruction({ ...newCase('nightstand'), depth: 10 });
  eq('…a case too shallow for any slide says so', shallow.checks.some((c) => /too shallow for any Side mount/.test(c)), true);
  // Bed drawers (side-mount): queen platform, 2 a side. Cut-out (fw − 1) × (fh − 1); fw = (L − 3 − 1.5 − 2)/2 − 1/8, fh = 13.25 − 2
  const b = { ...newBed(), drawers: 2, drawerSides: 'both' as const };
  const L = 84 - 1.5; const fw = (L - 3 - 1.5 - 2) / 2 - 0.125, fh = 13.25 - 2;
  // Box: floor16(fw − 1 − 1-1/16) × floor16(fh − 1 − 1/2); length: the pocket (32 − 3 − 3/4 − 3/8 = 27.875) less 1/2 → 24
  const f16 = (v: number) => Math.floor(v * 16 + 1e-6) / 16;
  eq('CS-612 bed drawer boxes for side mount, from the cut-out and the pocket', of(bedConstruction(b), 'Drawer box (Eagle dovetail, purchased)'), `4×${r4(f16(fw - 1 - 1.0625))}×${r4(f16(fh - 1 - 0.5))}×24`);
}

// ---------- CS-615: knob and pull holes on five-piece drawer fronts ----------
{
  // A paint-grade dresser with five-piece fronts: 2-1/4 stiles and rails, 3/8 grooves, 1/4 MDF panels 1/16 small (1/32 each side)
  // The panel's left edge is 2.25 − 0.375 + 1/32 = 1.90625 from the front's; its bottom edge the same
  const d: CasePiece = { ...newCase('dresser'), frontStyle: 'shaker' };
  const k = caseConstruction(d);
  const panels = k.components.filter((c) => c.name === 'Drawer front panel');
  // Full-width fronts 58.375 wide: two knobs at 58.375/4 = 14.59375 and 3/4 = 43.78125 → 12.6875 and 41.875 from the panel's edge
  // Their height 7.4167: knobs at 3.7083, 1.8021 up from the panel's bottom edge (1 13/16 to the 1/16)
  const wide = panels.find((c) => c.assembly.startsWith('Drawer front 58'))!;
  eq('CS-615 five-piece fronts: the knob holes go on the panel, placed from its edges', wide.machining.find((m) => /knob hole/.test(m)), '2 knob holes through, 12 11/16" and 41 7/8" from the panel’s left edge, 1 13/16" up from its bottom edge');
  // Top-row fronts 29.125: over 24", two knobs at 7.28125 and 21.84375 → 5.375 and 19.9375 from the panel's edge; 6.875 high: 3.4375 − 1.90625 = 1.53125 (1 9/16)
  const small = panels.find((c) => c.assembly.startsWith('Drawer front 29'))!;
  eq('…the top row’s fronts too', small.machining.find((m) => /knob hole/.test(m)), '2 knob holes through, 5 3/8" and 19 15/16" from the panel’s left edge, 1 9/16" up from its bottom edge');
  eq('…no holes put on the stiles or rails (they don’t pass through them)', k.components.filter((c) => /Drawer front (stile|rail)/.test(c.name)).every((c) => !c.machining.some((m) => /hole/.test(m))), true);
  eq('…pulls are said as pulls', caseConstruction({ ...d, hardware: 'pulls' }).components.filter((c) => c.name === 'Drawer front panel').every((c) => c.machining.some((m) => /pull hole/.test(m))), true);
  eq('…no hardware, no holes', caseConstruction({ ...d, hardware: 'none' }).components.every((c) => !c.machining.some((m) => /(knob|pull) hole/.test(m))), true);
  // A solid floating panel with a knob through it: pinned on the knob line
  eq('…a solid floating panel is pinned on the knob line', caseConstruction({ ...d, grade: 'solid', species: 'Walnut' }).components.filter((c) => c.name === 'Drawer front panel').every((c) => c.machining.some((m) => /pins it on that line/.test(m))), true);
  // The slab front keeps its holes as before
  eq('…slab fronts unchanged', caseConstruction(newCase('dresser')).components.find((c) => c.name === 'Drawer front')!.machining[0], '2 knob holes through, 7 5/16" in from each end, 3 7/16" down');
}

// ---------- CS-616: the countertop's overhang from the face of the fronts ----------
{
  // A 30" base, 24 deep, countertop overhang 1, doors 3/4. Overlay: 24 + 3/4 + 1 = 25.75. Inset (flush with the face frame): 24 + 1 = 25
  const s = p.settings;
  const top = (c: Cabinet, set = s) => buildParts(c, set).find((x) => x.role === 'counter')!.width;
  const b = place([['base-door', 'back', 0, { countertop: true }]])[0];
  eq('CS-616 overlay: the top 1" past the doors (24 + 3/4 + 1)', top(b), 25.75);
  eq('CS-616 inset: 1" past the face frame (24 + 1)', top(b, { ...s, doorMount: 'inset' }), 25);
  eq('…a job drawn before keeps its tops as drawn and priced (24 + 3/4 + 1)', top(b, { ...s, doorMount: 'inset', topFace: 'door' }), 25.75);
  // A file saved before this has no topFace in its settings
  const older = (x: Project) => { const { topFace: _t, ...rest } = x.settings; void _t; return { ...x, settings: rest } as Project; };
  const signed = normalize(older({ ...sampleProject(), portal: { jobId: 'x', status: { signed: { at: 1 } } } } as unknown as Project));
  eq('…stamped when opened: an older priced job keeps "door", an older unpriced one and a new one "face"', `${signed.settings.topFace} ${normalize(older(sampleProject())).settings.topFace} ${normalize(sampleProject()).settings.topFace}`, 'door face face');
  eq('…and a stamp already on a job stays', normalize({ ...sampleProject(), settings: { ...sampleProject().settings, topFace: 'face' }, portal: { jobId: 'x', status: { signed: { at: 1 } } } } as unknown as Project).settings.topFace, 'face');
}

// ---------- Assembly resizing ----------
{
  // Benchmark 03's bookcase wall: three 30" columns (a library base under an upper), all one equal group, symmetric
  const cabs = place([['library-base', 'back', 0], ['library-base', 'back', 30], ['library-base', 'back', 60], ['library-upper', 'back', 0], ['library-upper', 'back', 30], ['library-upper', 'back', 60]]);
  const a = makeAssembly(cabs, 'Bookcase wall').assembly!;
  const widths = (w: number) => { const r = resized(a, w); return r.cabs ? [...new Set(r.cabs.map((c) => `${c.offset}+${c.width}`))].join(' ') : r.problem!; };
  eq('assembly: 90 → 96: three 32s', widths(96), '0+32 32+32 64+32');
  // 100/3 = 33.333: each 33.3125 (to the 1/16), the 1/16 left over to the middle one so they add up exactly
  eq('…90 → 100: 33.3125, 33.375, 33.3125 (exactly 100)', widths(100), '0+33.3125 33.3125+33.375 66.6875+33.3125');
  eq('…too narrow (three columns at 6" minimum need 18): refused, saying why', /too narrow/.test(widths(17)), true);
  // The resized cabinets: a 32" library base's bottom 32 − 2 × 3/4 + 2 × 1/4 = 31; its face frame rails 32 − 2 × 1.5 = 29; the upper's shelves 30.5 − 1/16
  const base32 = resized(a, 96).cabs!.find((c) => c.kind === 'base')!;
  const up32 = resized(a, 96).cabs!.find((c) => c.kind === 'wall')!;
  const bp = buildParts(base32, p.settings), up = buildParts(up32, p.settings);
  eq('…a resized base’s panels and face frame follow its width', `${bp.find((x) => x.name === 'Bottom')!.length} ${bp.find((x) => x.name === 'Top rail')!.length} ${bp.find((x) => x.name === 'Back')!.width}`, '31 29 31');
  eq('…and the upper’s shelves', up.find((x) => x.name === 'Adjustable shelf')!.length, 30.4375);
  // The mudroom (18 + 33 + 33 + 18 = 102) to 108: all flexible, in proportion: 18 × 108/102 = 19.0588 → 19.0625; 33 × 108/102 = 34.941 → 34.9375; 2 × 19.0625 + 2 × 34.9375 = 108
  const m = makeAssembly(mudroom102(), 'Mudroom').assembly!;
  const mr = resized(m, 108).cabs!;
  eq('assembly: the mudroom 102 → 108 in proportion, lockers and benches each equal, adding up', [...new Set(mr.map((c) => `${c.offset}+${c.width}`))].sort((x, y) => parseFloat(x) - parseFloat(y)).join(' '), '0+19.0625 19.0625+34.9375 54+34.9375 88.9375+19.0625');
  eq('…the cubbies follow the benches under them', mr.filter((c) => c.kind === 'wall').map((c) => `${c.offset}+${c.width}`).join(' '), '19.0625+34.9375 54+34.9375');
}

console.log(`check:engineering ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
