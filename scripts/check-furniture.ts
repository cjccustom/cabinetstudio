// Furniture components and hardware (sprint 6.1b: CS-601, CS-602). Expected values are worked out here
// by hand from each fixture's inputs, not from the code under test:
//   CS-601 pieces that differ in size are never listed under one size: one component per distinct
//          geometry, identical ones counted together, the same in the parts, engineering components,
//          drawings, estimate and the benchmark export
//   CS-602 one knob/pull placement (one per door leaf; one per drawer front, two over 24" wide) used by
//          the 3D, the engineering schedule and the allowance; hinges per leaf; bed slides per drawer
// Fictional data only.   npm run check:furniture
import { caseEstimate, caseParts, mergedByName, newCase, type CasePiece } from '../src/model/casePiece';
import { engineerBed, engineerCase } from '../src/model/pieceEngineering';
import { bedEstimate, bedParts, bedSize, newBed, type Bed } from '../src/model/bed';
import { qtyOf, type TablePart } from '../src/model/tableParts';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { eaglePrice } from '../src/model/eagle';
import { toCurrentCalc } from '../src/model/quote';
import { pieceEngineeringHtml } from '../src/drawings/pieceEngineeringDoc';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const r4 = (v: number) => Math.round(v * 10000) / 10000;
/** The parts of a name as "qty×length×width" per size, in order. */
const sizes = (parts: TablePart[], name: string) => parts.filter((x) => x.name === name).map((x) => `${x.qty}×${r4(x.length)}×${r4(x.width)}`).join(' + ');
const fastener = (e: { fasteners: { name: string; qty: number }[] }, name: string) => e.fasteners.find((f) => f.name === name)?.qty ?? 0;
const p0 = normalize(sampleProject());
const fresh: Project = { ...p0, portal: undefined, contract: undefined, dropbox: undefined } as Project;

// ---- Benchmark 09: the solid walnut dresser (60 × 20 × 34, plinth 3.5, top 7/8, overhang 3/4, a 7" row split in two over three equal rows) ----
{
  const d: CasePiece = { ...newCase('dresser'), id: 'case-bm9', name: 'Walnut dresser', grade: 'solid', species: 'Walnut', finish: 'oil', solidMethod: 'traditional' };
  // Case 60 − 2 × 0.75 = 58.5 wide; face 3.5 to 34 − 0.875 = 33.125, so 29.625 tall; the three equal rows (29.625 − 7) / 3 = 7.541667
  // Fronts are the opening less a 1/8" gap: top row 58.5 / 2 − 0.125 = 29.125 × 7 − 0.125 = 6.875; full rows 58.375 × 7.416667
  const parts = caseParts(d);
  eq('CS-601 dresser: two upper fronts and three full-width fronts, each at its own size', sizes(parts, 'Drawer front'), '2×29.125×6.875 + 3×58.375×7.4167');
  eq('…five in all', qtyOf(parts, 'Drawer front'), 5);
  eq('…each front’s placed box is its listed size', parts.filter((x) => x.name === 'Drawer front').every((x) => x.boxes.every((b) => Math.abs(b.size[0] - x.length) < 1e-6 && Math.abs(b.size[1] - x.width) < 1e-6)), true);
  eq('…the one divider in the top row is that row’s height less a 3/4" web frame (7 − 0.75), as deep as the case less front and back (19.25 − 0.75 − 0.25)', sizes(parts, 'Divider between openings'), '1×6.25×18.25');
  const e = engineerCase(d, fresh);
  eq('CS-601 engineering components: the same two front sizes', e.components.filter((x) => x.name === 'Drawer front').map((x) => `${x.qty}×${r4(x.finished.l)}×${r4(x.finished.w)}`).join(' + '), '2×29.125×6.875 + 3×58.375×7.4167');
  // Every front is over 24" wide, so two knobs each: 2 × 2 + 3 × 2 = 10; five drawers, five pairs of slides
  eq('CS-602 dresser knobs: the 3D places 10', qtyOf(parts, 'Knob'), 10);
  eq('…the engineering schedule lists 10', fastener(e, 'Knobs'), 10);
  eq('…the allowance prices 10 at $8', caseEstimate(d, fresh).materials.find((m) => m.label.startsWith('Knobs'))?.cost, 80);
  // The slides the boxes are sized for (CS-612): the shop standard, Blum Tandem 563H (1/2" sides); 18 clear (19.25 less the 3/4 front and 1/2 back) less 1/2 rear: 15"
  eq('…five pairs of Tandem 563H slides, 15"', `${fastener(e, 'Drawer slides (pairs)')} ${e.fasteners.find((f) => f.name === 'Drawer slides (pairs)')?.spec.slice(0, 34)}`, '5 Blum Tandem 563H (undermount), 15"');
  eq('…no hinges (no doors)', fastener(e, 'Hinges'), 0);
  // Drawer boxes priced at their own fronts: 2 at the 29.125 × 6.875 size and 3 at 58.375 × 7.4167, slide 15
  const boxes = 2 * eaglePrice('drawerBox', 29.125 - 1.5, 6.875 - 1.5, 15) + 3 * eaglePrice('drawerBox', 58.375 - 1.5, 7.416667 - 1.5, 15) + 5 * 38;
  eq('CS-601 estimate: each drawer box at its own front’s size', Math.round(caseEstimate(d, fresh).materials.find((m) => m.label.startsWith('Drawer boxes'))!.cost * 100) / 100, Math.round(boxes * 100) / 100);
  const html = pieceEngineeringHtml({ kind: 'case', name: d.name, size: '60 × 20 × 34', species: 'Walnut', parts, e, company: ['Fictional shop'], job: 'Fixture' });
  eq('CS-601 engineering drawing lists both front sizes', [/29 1\/8" × 6 7\/8"/.test(html), /58 3\/8" × 7 /.test(html)].join(), 'true,true');

  // A job whose price went out before exact components keeps the estimate it was priced with (the five fronts at the largest size)
  // A job already signed when it was first opened here: priced before exact components (CS-611 stamps it 1)
  const signed = normalize({ ...sampleProject(), portal: { jobId: 'x', status: { signed: { at: 1 } } } } as unknown as Project);
  const legacy = 5 * (eaglePrice('drawerBox', 58.375 - 1.5, 7.416667 - 1.5, 15) + 38);
  eq('pricing held: a signed job’s drawer boxes as priced (five at the largest front)', Math.round(caseEstimate(d, signed).materials.find((m) => m.label.startsWith('Drawer boxes'))!.cost * 100) / 100, Math.round(legacy * 100) / 100);
  eq('…and opting it in uses the exact components', Math.round(caseEstimate(d, toCurrentCalc(signed, 'furniture')).materials.find((m) => m.label.startsWith('Drawer boxes'))!.cost * 100) / 100, Math.round(boxes * 100) / 100);
  eq('…the old grouping is the largest size of each, counted together', sizes(mergedByName(parts), 'Drawer front'), '5×58.375×7.4167');
  eq('…a priced job’s cut list and engineering are exact all the same', sizes(engineerCase(d, signed).components.map((x) => ({ name: x.name, qty: x.qty, length: x.finished.l, width: x.finished.w } as TablePart)), 'Drawer front'), '2×29.125×6.875 + 3×58.375×7.4167');
}

// ---- Other configurations ----
{
  // Chest: 36 wide (case 34.5), face 50 − 0.875 − 3.5 = 45.625; rows 6.5 (split 2), 7.5, 8.5, 9.5 and the rest 13.625
  const ch = newCase('chest');
  eq('CS-601 chest: six fronts in five sizes', sizes(caseParts(ch), 'Drawer front'), '2×17.125×6.375 + 1×34.375×7.375 + 1×34.375×8.375 + 1×34.375×9.375 + 1×34.375×13.5');
  // 17.125 is under 24: one knob each; the four 34.375 fronts two each: 2 + 8
  eq('CS-602 chest: 10 knobs, the same in the 3D, schedule and allowance', `${qtyOf(caseParts(ch), 'Knob')} ${fastener(engineerCase(ch, fresh), 'Knobs')} ${caseEstimate(ch, fresh).materials.find((m) => m.label.startsWith('Knobs'))?.cost}`, '10 10 80');

  // Sideboard: 66 wide (case 64.5, thirds 21.5), legs 8, a 5" drawer row and a door row, three across, a shelf in each door bay
  const sb = newCase('sideboard');
  const sp = caseParts(sb);
  // The door row is 36 − 0.875 − 8 − 5 = 22.125, the door 22.125 − 0.125 = 22 tall, 21.5 − 0.125 = 21.375 wide
  eq('CS-601 sideboard: three 22 × 21.375 doors, single (not over 24")', sizes(sp, 'Door'), '3×22×21.375');
  // Shelves: an end bay loses a full 3/4" side and half a divider (21.5 − 0.75 − 0.375 = 20.375); the middle half a divider each side (20.75)
  eq('CS-601 sideboard shelves: the end bays’ narrower than the middle one', sizes(sp, 'Adjustable shelf'), '2×20.375×16 + 1×20.75×16');
  // Dividers: drawer row 5 − 0.75 = 4.25 (two), door row (36 − 0.875 − 8 − 5) − 0.75 = 21.375 (two)
  eq('CS-601 sideboard dividers at each row’s height', sizes(sp, 'Divider between openings'), '2×4.25×16.25 + 2×21.375×16.25');
  const se = engineerCase(sb, fresh);
  // One knob per drawer (3, each 21.375) and per door (3): 6; two hinges per door: 6; one bumper per door: 3
  eq('CS-602 sideboard: 6 knobs, the same in the 3D, schedule and allowance', `${qtyOf(sp, 'Knob')} ${fastener(se, 'Knobs')} ${caseEstimate(sb, fresh).materials.find((m) => m.label.startsWith('Knobs'))?.cost}`, '6 6 48');
  eq('CS-602 sideboard: hinges and bumpers per door leaf (3 doors)', `${fastener(se, 'Hinges')} ${fastener(se, 'Door bumpers')} ${caseEstimate(sb, fresh).materials.find((m) => m.label === 'Concealed hinges')?.detail}`, '6 3 6 soft-close hinges');
  eq('…shelf pins for three shelves', fastener(se, 'Shelf pins'), 12);

  // A door opening over 24": a pair of leaves, a knob on each, two hinges on each
  const wide = { ...sb, rows: [sb.rows[0], { ...sb.rows[1], split: 1 as const }] };
  // 3 drawer knobs + one on each leaf = 5
  eq('CS-602 one 64.5 door opening: a pair, 5 knobs (3 drawers + 2 leaves) in the 3D and schedule, 4 hinges', `${qtyOf(caseParts(wide), 'Door')} ${qtyOf(caseParts(wide), 'Knob')} ${fastener(engineerCase(wide, fresh), 'Knobs')} ${fastener(engineerCase(wide, fresh), 'Hinges')}`, '2 5 5 4');

  // The 24" boundary for two knobs: a front exactly 24 takes one, 24.125 takes two. Case width = front + 1/8 + 2 × 3/4 overhang
  const one = { ...newCase('nightstand'), width: 24 + 0.125 + 1.5, rows: [{ id: 'r', type: 'drawer' as const, h: null, split: 1 as const }] };
  const two = { ...one, width: 24.125 + 0.125 + 1.5 };
  eq('CS-602 boundary: a 24" front takes one knob, a 24-1/8" front two (3D and schedule)', `${sizes(caseParts(one), 'Drawer front').split('×')[1]} ${qtyOf(caseParts(one), 'Knob')} ${fastener(engineerCase(one, fresh), 'Knobs')} | ${qtyOf(caseParts(two), 'Knob')} ${fastener(engineerCase(two, fresh), 'Knobs')}`, '24 1 1 | 2 2');
  eq('…and pulls the same', `${qtyOf(caseParts({ ...two, hardware: 'pulls' }), 'Pull')} ${fastener(engineerCase({ ...two, hardware: 'pulls' }, fresh), 'Pulls')}`, '2 2');
  eq('…no hardware: none anywhere', `${qtyOf(caseParts({ ...two, hardware: 'none' }), 'Knob')} ${fastener(engineerCase({ ...two, hardware: 'none' }, fresh), 'Knobs')}`, '0 0');

  // Inset dresser: fronts inside a 1-1/2" face frame with 3/32" reveals, three sizes (the top pair, the two middle rows, the bottom row)
  const ins = { ...newCase('dresser'), fronts: 'inset' as const };
  const ip = caseParts(ins);
  eq('CS-601 inset dresser: no front listed at another’s size', ip.filter((x) => x.name === 'Drawer front').every((x) => x.boxes.every((b) => Math.abs(b.size[0] - x.length) < 1e-6 && Math.abs(b.size[1] - x.width) < 1e-6)), true);
  eq('…five fronts in three sizes', `${qtyOf(ip, 'Drawer front')} ${ip.filter((x) => x.name === 'Drawer front').length}`, '5 3');
}

// ---- Hand edits stay on the piece they were made to ----
{
  const d = newCase('dresser');
  // Box order: the two top fronts are 0 and 1, the full-width rows 2, 3, 4. Shorten front 3 (the second full-width row) to 6"
  const before = caseParts(d).filter((x) => x.name === 'Drawer front').flatMap((x) => x.boxes.map((b, j) => ({ i: x.boxIndex![j], y: b.min[1] })));
  const y3 = before.find((x) => x.i === 3)!.y;
  const edited = caseParts({ ...d, edits: { 'Drawer front#3': { size: [null, 6, null] } } });
  eq('edits: the resized front is listed at its new size, apart from the others', sizes(edited, 'Drawer front'), '2×29.125×6.875 + 2×58.375×7.4167 + 1×58.375×6');
  const moved = edited.filter((x) => x.name === 'Drawer front').flatMap((x) => x.boxes.map((b, j) => ({ i: x.boxIndex![j], h: b.size[1], top: b.min[1] + b.size[1] })));
  eq('…on the right box (index 3, its top where it was)', `${moved.find((x) => x.i === 3)!.h} ${r4(moved.find((x) => x.i === 3)!.top)}`, `6 ${r4(y3 + 7.416667)}`);
  const hidden = caseParts({ ...d, edits: { 'Drawer front#0': { hidden: true } } });
  eq('edits: hiding one top front leaves 1 + 3, the others keeping their indexes', `${sizes(hidden, 'Drawer front')} | ${hidden.filter((x) => x.name === 'Drawer front').flatMap((x) => x.boxIndex!).join(',')}`, '1×29.125×6.875 + 3×58.375×7.4167 | 1,2,3,4');
  eq('…and its knobs aren’t the edit’s business: still 10 placed (edit those separately)', qtyOf(hidden, 'Knob'), 10);
}

// ---- Beds ----
{
  // Queen platform bed, two drawers each side: four identical fronts, one component; four pairs of slides
  const b: Bed = { ...newBed(), drawers: 2, drawerSides: 'both' };
  const bp = bedParts(b);
  eq('CS-601 bed: four identical drawer fronts listed once, four of them', `${bp.filter((x) => x.name === 'Drawer front').length} ${qtyOf(bp, 'Drawer front')}`, '1 4');
  const be = engineerBed(b, fresh);
  eq('CS-602 bed: slides for every drawer (both sides), the same count the estimate prices', `${fastener(be, 'Drawer slides (pairs)')} ${/^4 × /.test(bedEstimate(b, fresh).materials.find((m) => m.label.startsWith('Drawer boxes'))!.detail)}`, '4 true');
  eq('…one side only: two', fastener(engineerBed({ ...b, drawerSides: 'left' }, fresh), 'Drawer slides (pairs)'), 2);
  // Mattress stops, 3/4 × 1-1/2 on the deck's outer edge: the foot piece the full width W, each side the length L less the foot piece
  const { W, L } = bedSize(b);
  eq('CS-601 bed mattress stops: foot at the full width, two sides butting it', sizes(bp, 'Mattress stop'), `1×${r4(W)}×1.5 + 2×${r4(L - 0.75)}×1.5`);
  eq('…each stop’s box its listed size and section', bp.filter((x) => x.name === 'Mattress stop').every((x) => x.boxes.every((bx) => [...bx.size].sort((a, c) => a - c).map(r4).join() === [x.thick, x.width, x.length].map(r4).sort((a, c) => a - c).join())), true);
  // A job already signed when it was first opened here: priced before exact components (CS-611 stamps it 1)
  const signed = normalize({ ...sampleProject(), portal: { jobId: 'x', status: { signed: { at: 1 } } } } as unknown as Project);
  const solid = (p: Project) => bedEstimate(b, p).materials.find((m) => /lumber/.test(m.label))!.cost;
  eq('pricing held: a signed bed’s lumber as priced (stops at the inside width), a new one at the exact stops', solid(signed) < solid(fresh), true);
}

// ---- Apron tenon length: a shop choice, in the parts and joinery, never in the price ----
{
  const { newTable, tableEstimate } = await import('../src/model/furniture');
  const { tableParts } = await import('../src/model/tableParts');
  const { engineer } = await import('../src/model/joinery');
  // A fictional 54 x 16 bench on 2" square legs, 3" aprons
  const bench = { ...newTable(), kind: 'bench' as const, use: 'Bench', length: 54, width: 16, height: 18, top: 1.125, legSize: 2, leg: 'square' as const, base: 'legs' as const, apron: 3 };
  const short = { ...bench, tenonLength: 0.5625 };
  const apron = (t: typeof bench) => tableParts(t).find((x) => x.name === 'Apron, end')!.length;
  eq('tenons: a 2" leg with 1" apron tenons warns they meet, and names a length that clears (mortises 1/16" deeper)', engineer(bench).checks.find((c) => /tenons meet/.test(c))?.includes('shorten them to 9/16"'), true);
  eq('tenons: 5/8" still has the mortises meet', engineer({ ...bench, tenonLength: 0.625 }).checks.some((c) => /tenons meet/.test(c)), true);
  eq('tenons: 9/16" tenons and their mortises clear each other', engineer(short).checks.some((c) => /tenons meet/.test(c)), false);
  eq('tenons: the apron is 7/8" shorter (9/16" each end, not 1")', r4(apron(bench) - apron(short)), 0.875);
  eq('tenons: the joint names the 9/16" tenon', engineer(short).joints.some((j) => /Apron/.test(j.label) && /9\/16" long/.test(j.detail)), true);
  const price = (t: typeof bench) => { const e = tableEstimate(t, fresh); return JSON.stringify([e.hours, e.materials, e.bf]); };
  eq('tenons: the price is unchanged by the tenon length', price(short), price(bench));
}

// ---- Festool Dominos: sized for the rail, as deep in the leg as the other apron's mortise allows ----
{
  const { newTable, tableEstimate } = await import('../src/model/furniture');
  const { tableParts } = await import('../src/model/tableParts');
  const { engineer, dominoFor } = await import('../src/model/joinery');
  // 7/8" rail: 8 mm Domino. Room 0.655" in a 2" leg (2 - 3/4 - (7/8 + 8 mm)/2): 15 mm (0.59") is the deepest
  // DF 500 setting leaving 1/32"; in a 3" leg, 28 mm. The other half in the rail on the next setting up.
  eq('domino: 2" leg, 7/8" apron', JSON.stringify(dominoFor(0.875, 0.655)), JSON.stringify({ t: 8, w: 22, length: 40, leg: 15, rail: 25 }));
  eq('domino: 3" leg, 7/8" apron', JSON.stringify(dominoFor(0.875, 1.655)), JSON.stringify({ t: 8, w: 22, length: 50, leg: 28, rail: 25 }));
  eq('domino: 3/4" rail takes a 6 mm', dominoFor(0.75, 1)?.t, 6);
  eq('domino: no room under 12 mm + 1/32"', dominoFor(0.875, 0.45), null);
  const bench = { ...newTable(), kind: 'bench' as const, use: 'Bench', length: 54, width: 16, height: 18, top: 1.125, legSize: 2, leg: 'square' as const, base: 'legs' as const, apron: 3, stretchers: 'h' as const };
  const dom = { ...bench, joinery: 'loose-tenon' as const };
  const e = engineer(dom);
  const j = (re: RegExp) => e.joints.find((x) => re.test(x.label));
  eq('domino: no tenons-meet warning', e.checks.some((c) => /tenons meet|No room/.test(c)), false);
  eq('domino: 3" apron takes two, 15 mm in the leg', /^2 Festool Dominos 8 × 40 per end, .*: 15 mm deep in the leg/.test(j(/Apron, end into/)?.detail ?? ''), true);
  // 76.2 mm apron, 22 mm Dominos 10 mm apart: centres 38.1 -/+ 16 = 22.1 and 54.1
  eq('domino: centres 22.1 and 54.1 mm down', /centred 22\.1 mm and 54\.1 mm down/.test(j(/Apron, end into/)?.detail ?? ''), true);
  // room 2 - (3/4 + (7/8 + 8 mm)/2) = 0.6550" less 15 mm (0.5906") = 0.0645" = 1.6 mm
  eq('domino: apron mortises 1.6 mm apart in the leg', /mortises stay 1\.6 mm apart/.test(j(/Apron, end into/)?.detail ?? ''), true);
  // 7/8 / 2 - 4 mm = 0.28" = 7.1 mm of apron each side of the mortise
  eq('domino: 7.1 mm of apron each side', /7\.1 mm each side of the mortise/.test(j(/Apron, end into/)?.detail ?? ''), true);
  // 1" end stretcher less 15 mm = 10.4 mm behind the mortise
  eq('domino: 10.4 mm of end stretcher left', /leaves 10\.4 mm of the 1" end stretcher/.test(j(/Stretcher, center/)?.detail ?? ''), true);
  eq('domino: 8 per apron pair', j(/Apron, end into/)?.count, 8);
  eq('domino: centre stretcher into the 1" end stretcher, 15 mm', /15 mm deep in the end stretcher/.test(j(/Stretcher, center/)?.detail ?? ''), true);
  const len = (t: typeof bench, n: string) => tableParts(t).find((x) => x.name === n)!.length;
  eq('domino: aprons stop at the legs (2" shorter than with 1" tenons)', r4(len(bench, 'Apron, end') - len(dom, 'Apron, end')), 2);
  eq('domino: stretchers too', r4(len(bench, 'Stretcher, end') - len(dom, 'Stretcher, end')), 2);
  eq('domino: Dominos in the hardware', e.fasteners.filter((f) => f.name === 'Festool Dominos').reduce((a, f) => a + f.qty, 0), 8 + 8 + 4 + 2);
  const price = (t: typeof bench) => { const x = tableEstimate(t, fresh); return JSON.stringify([x.hours, x.materials, x.bf]); };
  eq('domino: the price is unchanged by the joinery choice', price(dom), price(bench));
}

// ---- Corner blocks: across the inside corners, a hanger bolt into each leg; never in the price ----
{
  const { newTable, tableEstimate } = await import('../src/model/furniture');
  const { tableParts, cornerBlock } = await import('../src/model/tableParts');
  const { engineer } = await import('../src/model/joinery');
  // 3" leg, 4" apron: aprons' inside faces 1-5/8" in; back face 2" past the leg: a = 3 - 1.625 + 2 = 3.375,
  // back 3.375 x 1.414 = 4.77 -> 4-3/4; front 4.77 + 2 x 1.125 = 7.02 -> 7; gap (3.25 + 3.375 - 6)/1.414 = 0.44 -> 7/16
  eq('blocks: 3" leg geometry', JSON.stringify(cornerBlock(3, 4)), JSON.stringify({ length: 7, back: 4.75, gap: 0.4375, height: 3.5 }));
  const table = { ...newTable(), length: 64, width: 44, height: 30, top: 1.125, legSize: 3, leg: 'square' as const, base: 'legs' as const, apron: 4, joinery: 'loose-tenon' as const };
  const withB = { ...table, cornerBlocks: true };
  const b = tableParts(withB).find((p) => p.role === 'block');
  eq('blocks: four, 7" x 3-1/2" x 1-1/8"', b && `${b.qty}×${b.length}×${b.width}×${b.thick}`, '4×7×3.5×1.125');
  eq('blocks: none unless asked', tableParts(table).some((p) => p.role === 'block'), false);
  const e = engineer(withB);
  eq('blocks: joint listed', e.joints.some((j) => /Corner blocks/.test(j.label)), true);
  // bolt: 1-1/8 + 7/16 + 1-3/4 = 3.31 -> 3-1/2
  eq('blocks: four 5/16 x 3-1/2 hanger bolts', e.fasteners.find((f) => /Hanger bolts/.test(f.name))?.spec, '5/16-18 × 3 1/2"');
  eq('blocks: 16 screws', e.fasteners.find((f) => /corner blocks/.test(f.name))?.qty, 16);
  const price = (t: typeof table) => { const x = tableEstimate(t, fresh); return JSON.stringify([x.hours, x.materials, x.bf]); };
  eq('blocks: the price is unchanged', price(withB), price(table));
}

// ---- Traditional H stretcher: the centre stretcher's stub tenon fits the 1" end stretcher ----
{
  const { newTable } = await import('../src/model/furniture');
  const { tableParts } = await import('../src/model/tableParts');
  const { engineer } = await import('../src/model/joinery');
  const bench = { ...newTable(), kind: 'bench' as const, use: 'Bench', length: 54, width: 16, height: 18, top: 1.125, legSize: 2, leg: 'square' as const, base: 'legs' as const, apron: 3, stretchers: 'h' as const };
  const j = engineer(bench).joints.find((x) => /Stretcher, center/.test(x.label));
  // 1" host less 3/8" left behind less 1/16" mortise clearance: 9/16" tenon, 5/8" mortise, 3/8" left
  eq('traditional: centre stretcher into the end stretchers, not the legs', j?.label, 'Stretcher, center into the end stretchers');
  eq('traditional: 9/16" stub tenon, 5/8" mortise, 3/8" left', /9\/16" long; mortise 5\/8" deep, leaving 3\/8" of the 1" end stretcher/.test(j?.detail ?? ''), true);
  const dom = { ...bench, joinery: 'loose-tenon' as const };
  const len = (t: typeof bench, n: string) => tableParts(t).find((x) => x.name === n)!.length;
  eq('traditional: centre stretcher is 2 x 9/16" longer than with Dominos', r4(len(bench, 'Stretcher, center') - len(dom, 'Stretcher, center')), 1.125);
}

// ---- Corner-block bolt clear of the Dominos; the Domino drawings dimensioned ----
{
  const { newTable } = await import('../src/model/furniture');
  const { engineer, boltClearance } = await import('../src/model/joinery');
  const { joineryDetails } = await import('../src/drawings/furnitureEng');
  const table = { ...newTable(), length: 64, width: 44, height: 30, top: 1.125, legSize: 3, leg: 'square' as const, base: 'legs' as const, apron: 4, joinery: 'loose-tenon' as const, cornerBlocks: true };
  // 28 mm Domino: mortise inner corner at (3 - 1.1024, 3/4 + 7/16 + 4 mm) = (1.8976, 1.3450); to the diagonal
  // (1.8976 - 1.3450)/1.4142 = 0.3908, less the bolt's 5/32" radius = 0.2345" = 6.0 mm
  eq('bolt: 6.0 mm clear of the table Domino mortise', (boltClearance(table, 3)! * 25.4).toFixed(1), '6.0');
  eq('bolt: the joint says so', /passes 6\.0 mm clear of the nearest apron Domino mortise/.test(engineer(table).joints.find((j) => /Corner blocks/.test(j.label))?.detail ?? ''), true);
  eq('bolt: no clearance warning', engineer(table).checks.some((c) => /hanger bolt comes within/.test(c)), false);
  const titles = (t: typeof table) => joineryDetails(t, engineer(t)).map((d) => d.title);
  eq('drawing: table aprons drawn with 8 x 50 at 28/25', titles(table).some((x) => /Both aprons into the leg: 2 Festool Dominos 8 × 50 per end, 28 mm in the leg \/ 25 mm/.test(x)), true);
  const tableSvg = joineryDetails(table, engineer(table)).find((d) => /Both aprons/.test(d.title))!.svg;
  eq('drawing: the bolt path and its clearance are drawn', /hanger bolt \(corner block\)/.test(tableSvg) && /6\.0 mm clear/.test(tableSvg), true);
  const bench = { ...newTable(), kind: 'bench' as const, use: 'Bench', length: 54, width: 16, height: 18, top: 1.125, legSize: 2, leg: 'square' as const, base: 'legs' as const, apron: 3, stretchers: 'h' as const, joinery: 'loose-tenon' as const };
  const bd = joineryDetails(bench, engineer(bench));
  const both = bd.find((d) => /Both aprons/.test(d.title))!;
  eq('drawing: bench aprons 8 x 40 at 15/25, both mortises, 1.6 mm apart, centres from the top', /8 × 40 per end, 15 mm in the leg \/ 25 mm/.test(both.title) && /1\.6 mm/.test(both.svg) && />22\.1</.test(both.svg) && />54\.1</.test(both.svg) && (both.svg.match(/#9bd08f/g) ?? []).length === 1 && (both.svg.match(/#7aa6d6/g) ?? []).length >= 2, true);
  const j4 = bd.find((d) => /Centre stretcher into each end stretcher/.test(d.title))!;
  eq('drawing: J4 dimensioned: 15 mm, 10.4 mm left, 25 mm', /8 × 40, 15 mm in the end stretcher \/ 25 mm/.test(j4.title) && /10\.4 mm left/.test(j4.svg) && />25 mm</.test(j4.svg), true);
  const sched = bd.find((d) => /Domino schedule/.test(d.title))!.svg;
  eq('schedule: end stretchers 8 x 50 at 28 mm, aprons and centre 8 x 40 at 15 mm', /Stretcher, end into the legs<\/text><text[^>]*>8 × 50<\/text><text[^>]*>1<\/text><text[^>]*>28 mm/.test(sched) && /Apron, end into the legs<\/text><text[^>]*>8 × 40<\/text><text[^>]*>2<\/text><text[^>]*>15 mm/.test(sched) && /Stretcher, center into the end stretchers<\/text><text[^>]*>8 × 40/.test(sched), true);
  eq('drawing: no bolt drawn on the bench (no blocks)', /hanger bolt/.test(both.svg), false);
}

// Wood buttons (independent review): the groove takes the movement, the tongue stays engaged, rounding is on the safe side
{
  const { buttonFit } = await import('../src/model/joinery');
  const wide = buttonFit(0.65, 7 / 8);
  eq('button: groove deeper than the dry gap plus the travel', wide.grooveD > wide.gap.dry + wide.travel, true);
  eq('button: travel rounded up', wide.travel >= 0.65 / 2, true);
  eq('button: engagement rounded down', wide.minEngage <= wide.grooveD - wide.gap.dry - 0.65 / 2 + 1e-9, true);
  eq('button: a 44" red oak top keeps at least 1/16" of tongue in the groove', wide.ok && wide.minEngage >= 1 / 16, true);
  eq('button: humid-season gap leaves the tongue engaged', wide.grooveD - wide.gap.humid > 0, true);
  eq('button: tongue bears on the groove top, button sits 1/32" low', wide.tongueFromTop, wide.grooveBelow - 1 / 32);
  eq('button: tongue thinner than the groove', wide.tongueT < wide.grooveW, true);
  eq('button: 3/8" of apron left behind the groove', 7 / 8 - wide.grooveD >= 3 / 8 - 1e-9, true);
  const huge = buttonFit(1.2, 7 / 8);
  eq('button: too much movement for a 7/8" apron is reported', huge.ok, false);
}

// Buttons on the end aprons, figure-8s on the long aprons (owner choice for a wide top)
{
  const { figure8Fit, engineer } = await import('../src/model/joinery');
  const { newTable } = await import('../src/model/furniture');
  const f8 = figure8Fit(0.65);
  eq('figure-8: travel rounded up', f8.travel >= 0.325, true);
  eq('figure-8: every season keeps the arm between 20° and 80°', f8.ok, true);
  eq('figure-8: winter set closes toward the apron as the top widens', f8.range.dry[0] < f8.set.dry, true);
  eq('figure-8: too much movement is reported', figure8Fit(1.4).ok, false);
  const tbl = { ...newTable(), id: 't_mix', name: 'Mix table', length: 64, width: 44, top: 1.125, species: 'Red oak', legSize: 3, apron: 4, joinery: 'loose-tenon' as const, topAttach: 'buttons-figure8' as const };
  const e = engineer(tbl);
  const btn = e.fasteners.find((f) => /Wood buttons/.test(f.name)), f8s = e.fasteners.find((f) => /Figure-8/.test(f.name));
  eq('mixed: buttons only on the end aprons (2 × 3)', btn?.qty, 6);
  eq('mixed: figure-8s on the long aprons', (f8s?.qty ?? 0) >= 8, true);
  eq('mixed: two screws fix the top at the end aprons', e.fasteners.some((f) => /fixing the top/.test(f.name) && f.qty === 2), true);
  eq('mixed: movement note names the figure-8s', /figure-8s/.test(e.movement.note), true);
}

console.log(`check:furniture ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
