// Furniture construction (sprint 6.1c: CS-603, CS-604). The expected values are worked out here, by hand,
// from each fixture's inputs and the construction rules stated in pieceConstruction.ts (dado 1/4", sliding
// dovetail 3/8", web-frame rails 2-1/2" with 1" tenons, shiplap 3/8" laps with 1/16" gaps, drawer boxes
// 1" narrower and lower than their opening side-mount, 3/8" narrower undermount):
//   CS-603 bed supports: slat ledgers, slats that bear on them, center rails and their legs, deck cleats,
//          cross supports and drawer pockets, all as components
//   CS-604 the case and drawer joinery decide the components and their sizes; web frames, shiplapped
//          backs, plinths, frame-and-panel doors and fronts are built of their real parts; mirror-image
//          parts are listed apart; nothing approximate is presented as manufacturing-ready
//   and the internal manufacturing cost is separate from the selling price, which they never change.
// Fictional data only.   npm run check:construction
import { caseEstimate, newCase, type CasePiece } from '../src/model/casePiece';
import { bedEstimate, bedSize, newBed, type Bed } from '../src/model/bed';
import { bedConstruction, caseConstruction, type Construction } from '../src/model/pieceConstruction';
import { engineerBed, engineerCase } from '../src/model/pieceEngineering';
import { pieceEngineeringHtml, constructionOutlines } from '../src/drawings/pieceEngineeringDoc';
import { caseParts } from '../src/model/casePiece';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const p: Project = normalize(sampleProject());
/** The components of a name: "qty×l×w×t" per mark, with the hand where there is one. */
const of = (k: Construction, name: string) => k.components.filter((c) => c.name === name).map((c) => `${c.qty}×${r4(c.l)}×${r4(c.w)}×${r4(c.t)}${c.hand ? `:${c.hand}` : ''}`).join(' + ');
const count = (k: Construction, name: string) => k.components.filter((c) => c.name === name).reduce((t, c) => t + c.qty, 0);
const has = (k: Construction, name: string, text: RegExp) => k.components.filter((c) => c.name === name).every((c) => c.machining.some((m) => text.test(m)));

// ---------- CS-603: beds ----------
{
  // Benchmark 08: a queen frame bed (60 × 80 mattress, 1/2" clear each way: 61 × 81 inside; 3" legs: W 67, L 84 with the headboard on the bed), deck 14
  const b: Bed = { ...newBed(), id: 'bed-bm8', name: 'Oak queen bed', style: 'frame', grade: 'solid', species: 'White oak', headboard: 'panel', footboard: true, finish: 'oil' };
  const k = bedConstruction(b);
  eq('fixture: W 67, L 84', `${bedSize(b).W} ${bedSize(b).L}`, '67 84');
  // Side rails between the posts: 84 − 2 × 3 = 78; a 1 × 1-1/2 ledger the full length inside each
  eq('CS-603 slat ledgers: two, 78 × 1-1/2 × 1, on the side rails', of(k, 'Slat ledger'), '2×78×1.5×1');
  // Slats: 67 − 2 × 1-1/2 rails − 1/4 = 63.75; 13 along 78 (one every 6"); each end 63.75/2 − (33.5 − 1.5 − 1) = 0.875 on the ledger
  eq('CS-603 slats: 13 × 63.75 × 3.5 × 3/4', of(k, 'Slat'), '13×63.75×3.5×0.75');
  eq('…each bears 7/8" on a ledger', r4(63.75 / 2 - (67 / 2 - 1.5 - 1)), 0.875);
  // A 61" wide opening is over 50": a center rail on two legs; legs 14 − 3/4 − 3-1/2 = 9.75
  eq('CS-603 center support: a 78 rail', of(k, 'Center rail'), '1×78×3.5×1.5');
  eq('…on two 9.75 legs', of(k, 'Center support leg'), '2×9.75×2.5×2.5');
  // Posts: left and right are mirror images (the rail fitting faces the bed): four marks
  eq('CS-603 posts by hand: headboard 50, footboard 22, left and right apart', `${of(k, 'Headboard post')} | ${of(k, 'Footboard post')}`, '1×50×3×3:left + 1×50×3×3:right | 1×22×3×3:left + 1×22×3×3:right');
  // Headboard frame and panel: 61 between the posts, 3 panels (61/22 ≈ 3), 2 muntins 2" wide; height 50 − 10.5 = 39.5; rails 4 and 7
  // panel width (61 − 4)/3 + 2 × 3/8 = 19.75, less 1/8 each side for oak = 19.5; height 39.5 − 11 + 0.75 − 1/16 = 29.1875
  eq('CS-604 headboard: 3 floating panels, 2 muntins, top and bottom rails', `${of(k, 'Headboard panel')} | ${of(k, 'Headboard muntin')} | ${of(k, 'Headboard top rail')} | ${of(k, 'Headboard bottom rail')}`, '3×29.1875×19.5×0.5 | 2×30.5×2×1.25 | 1×63.5×4×1.25 | 1×63.5×7×1.25');
  eq('…the bottom rail doubles as the head end rail (no separate one)', `${has(k, 'Headboard bottom rail', /head end rail/)} ${count(k, 'End rail, head')}`, 'true 0');
  // Footboard 22: only 22 − 1 − 17.5 = 3.5 above the end rail: a solid rail, said in the checks
  eq('…the footboard is a solid rail (no room for a panel), and it’s said', `${of(k, 'Footboard top rail')} ${k.checks.some((c) => /no room for a panel/.test(c))}`, '1×63.5×3.5×1.25 true');
  eq('…a complete schedule (nothing left undetailed)', k.notDetailed.length, 0);

  // A twin frame bed (39 inside): no center support
  eq('CS-603 twin frame bed: no center rail', count(bedConstruction({ ...b, mattress: 'twin' }), 'Center rail'), 0);

  // Feet style, queen: rails 1-3/4; cleats inside all four rails: sides L − 3.5, ends W − 3.5 − 3 (between the side cleats)
  const fb: Bed = { ...newBed(), style: 'feet' };
  const fk = bedConstruction(fb), F = bedSize(fb);
  eq('CS-603 feet bed: deck cleats on all four rails', `${of(fk, 'Deck cleat, side')} | ${of(fk, 'Deck cleat, end')}`, `2×${r4(F.L - 3.5)}×1.5×1.5 | 2×${r4(F.W - 3.5 - 3)}×1.5×1.5`);
  eq('…two deck panels meeting over a center support on two feet', `${count(fk, 'Deck panel')} ${count(fk, 'Center support')} ${count(fk, 'Center support foot')}`, '2 1 2');

  // Platform, queen, two drawers each side: W = 61 + 3 = 64; deck inside the bands 61 wide (> 48: two panels)
  const pb: Bed = { ...newBed(), drawers: 2, drawerSides: 'both' };
  const pk = bedConstruction(pb), P = bedSize(pb);
  eq('fixture: platform W 64', P.W, 64);
  eq('CS-603 platform deck: two 30.5 panels, banded', `${of(pk, 'Deck panel')} | ${of(pk, 'Deck edge band, side')}`, `2×${r4(P.L - 1.5)}×30.5×0.75 | 2×${r4(P.L - 1.5)}×1.5×0.75`);
  // Base: run = L − 3 (the headboard on the bed, no head setback); drawer pockets: drawers + 1 walls a side, spine to side (32 − 3 − 3/4 − 3/8)
  eq('CS-603 platform base: drawer pocket walls 3 a side (6 alike), cut-outs in both sides', `${of(pk, 'Drawer pocket wall')} | ${has(pk, 'Base side', /2 drawer cut-outs/)}`, `6×27.875×${r4(14 - 0.75)}×0.75 | true`);
  eq('…four bought drawer boxes', count(pk, 'Drawer box (Eagle dovetail, purchased)'), 4);
  const left = bedConstruction({ ...pb, drawerSides: 'left' });
  eq('CS-603 drawers on the left only: the base sides differ (left cut out, right plain), cross supports on the right', `${left.components.filter((c) => c.name === 'Base side').map((c) => `${c.hand}:${c.machining.length}`).join(',')} ${count(left, 'Cross support') > 0}`, 'left:1,right:0 true');
  // Engineering: ledgers and the center support are components with joints, hardware for the center legs
  const e = engineerBed(b, p);
  eq('CS-603 engineering: the ledger joint names the ledger component (no "not drawn")', e.joints.some((j) => j.from === 'Slat ledger') && !e.joints.some((j) => /not drawn/.test(j.from)), true);
  eq('…center legs on hanger bolts with glides', `${e.fasteners.find((f) => /Hanger bolts for the center/.test(f.name))?.qty} ${e.fasteners.find((f) => /Glides for the center/.test(f.name))?.qty}`, '2 2');
  eq('…every component has its own mark', new Set(e.components.map((c) => c.mark)).size, e.components.length);
  const up = bedConstruction({ ...b, headboard: 'upholstered' });
  eq('an upholstered headboard isn’t detailed here: said, so the set isn’t manufacturing-ready', `${up.notDetailed.length} ${engineerBed({ ...b, headboard: 'upholstered' }, p).ready}`, '1 false');
}

// ---------- CS-604: case pieces ----------
{
  // Dresser: case 58.5 wide, sides 3/4 (inside 57), 19.25 deep less the 3/4 front: sides 18.5; face 29.625
  const d: CasePiece = { ...newCase('dresser'), id: 'case-bm9', name: 'Walnut dresser', grade: 'solid', species: 'Walnut', finish: 'oil', solidMethod: 'traditional' };
  const byJoint = (how: CasePiece['caseJoinery']) => caseConstruction({ ...d, caseJoinery: how });
  // Solid: shiplapped back 1/2 thick, so the bottom is 18.5 − 1/2 = 18 deep
  eq('CS-604 dovetailed case: sub-top through the sides (58.5), bottom in sliding dovetails (57 + 2 × 3/8)', `${of(byJoint('dovetail'), 'Sub-top')} | ${of(byJoint('dovetail'), 'Case bottom')}`, '1×58.5×18×0.75 | 1×57.75×18×0.75');
  eq('…dados and rabbets: both in 1/4" dados (57.5)', `${of(byJoint('dado-rabbet'), 'Sub-top')} | ${of(byJoint('dado-rabbet'), 'Case bottom')}`, '1×57.5×18×0.75 | 1×57.5×18×0.75');
  eq('…loose tenons, dowels, pocket screws: butted between the sides (57)', ['loose-tenon', 'dowel', 'pocket-screw'].map((h) => of(byJoint(h as CasePiece['caseJoinery']), 'Case bottom')).join(' | '), '1×57×18×0.75 | 1×57×18×0.75 | 1×57×18×0.75');
  eq('…the sides are machined for the joint chosen', `${has(byJoint('dovetail'), 'Case side', /sliding-dovetail socket/)} ${has(byJoint('loose-tenon'), 'Case side', /loose-tenon mortises/)} ${has(byJoint('dowel'), 'Case side', /dowel holes/)}`, 'true true true');
  eq('…and are mirror images, listed apart', byJoint('dovetail').components.filter((c) => c.name === 'Case side').map((c) => c.hand).join(','), 'left,right');
  // Web frames: 3 (four rows); each a front rail (walnut) and back rail (poplar) 57 + 2 × 1/4 = 57.5, and two side rails 18 − 2 × 2.5 + 2 × 1 = 15
  const k = byJoint('dovetail');
  // The first frame also carries the dado for the top-row divider: its rails are machined differently, so listed apart
  eq('CS-604 web frames: three, each four rails with tenons (the first one’s rails apart: the divider dado)', `${of(k, 'Web frame front rail')} | ${of(k, 'Web frame back rail')} | ${of(k, 'Web frame side rail')}`, '1×57.5×2.5×0.75 + 2×57.5×2.5×0.75 | 1×57.5×2.5×0.75 + 2×57.5×2.5×0.75 | 6×15×2.5×0.75');
  eq('…the front rail in the species, the rest secondary', `${k.components.find((c) => c.name === 'Web frame front rail')!.material} | ${k.components.find((c) => c.name === 'Web frame side rail')!.material}`, 'Walnut (solid) | Poplar (secondary)');
  eq('…a paint-grade case has plywood divider panels instead', `${count(caseConstruction({ ...d, grade: 'paint' }), 'Divider between rows')} ${count(caseConstruction({ ...d, grade: 'paint' }), 'Web frame front rail')}`, '3 0');
  // The top-row divider (7 − 3/4 + 2 × 1/4 = 6.75) sits in a dado in the sub-top above and the first web frame below
  eq('CS-604 the top-row divider’s dados: in the sub-top and the first web frame only', `${of(k, 'Divider between openings')} ${has(k, 'Sub-top', /dado for the dividers/)} ${k.components.filter((c) => c.name === 'Web frame front rail').length}`, '1×6.75×18×0.75 true 2');
  // Shiplapped back: 57 + 2 × 1/2 rabbets = 58 to cover; 11 boards (58/5.5); each (58 + 10 × (3/8 − 1/16)) / 11 = 5.5568
  const bw = (58 + 10 * (0.375 - 1 / 16)) / 11;
  eq('CS-604 shiplapped back: end boards left and right (mirror), nine middle boards', `${of(k, 'Back board, end')} | ${of(k, 'Back board, middle')}`, `1×29.625×${r4(bw)}×0.5:left + 1×29.625×${r4(bw)}×0.5:right | 9×29.625×${r4(bw)}×0.5`);
  eq('…the boards cover the back with their laps', r4(11 * bw - 10 * (0.375 - 1 / 16)), 58);
  eq('…a stain-grade case has a 1/4 plywood back instead', of(caseConstruction({ ...d, grade: 'stain' }), 'Back'), '1×29.625×57.75×0.25');
  // Drawer boxes (dovetail: bought), for the shop standard Blum Tandem 563H with 1/2" sides: Blum's deductions,
  // 5/8 off the clear width, 13/16 off the clear height, floored to 1/16; length the longest of 9–21 by 3
  // within the clear depth 19.25 − 3/4 − 1/2 back = 18, less 1/2 rear clearance = 17.5: 15
  // Top row clear 29.25 − 3/4 − 3/8 = 28.125 × 7 − 3/4 − 3/8 = 5.875: box 27.5 × 5.0625; middle rows clear 57 × 6.7917: 56.375 × 5.9375;
  // the bottom row clears the case bottom: 7.5417 − 3/8 − 3/4 = 6.4167: 5.5625
  eq('CS-604/CS-612 drawer boxes: one per size, for the slide chosen, the bottom row’s lower than the middle ones', of(k, 'Drawer box (Eagle dovetail, purchased)'), '2×27.5×5.0625×15 + 2×56.375×5.9375×15 + 1×56.375×5.5625×15');
  // Rabbeted and pinned: sides 15 × box height; front and back 1/2 shorter than the box (1/4 rabbets); bottom inside + 2 × 1/4 − 1/16
  const rb = caseConstruction({ ...d, drawerJoinery: 'rabbet-pinned' });
  eq('CS-604 rabbeted boxes (top row): sides, front and back, bottom', `${of(rb, 'Drawer box side').split(' + ')[0]} | ${of(rb, 'Drawer box front and back').split(' + ')[0]} | ${of(rb, 'Drawer box bottom').split(' + ')[0]}`, '4×15×5.0625×0.5 | 4×27×5.0625×0.5 | 2×26.9375×14.4375×0.25');
  eq('…doweled boxes: front and back between the sides (1" shorter)', of(caseConstruction({ ...d, drawerJoinery: 'dowel' }), 'Drawer box front and back').split(' + ')[0], '4×26.5×5.0625×0.5');
  // Plinth: set back 1": front 2 × 28.25 = 56.5 (mitered), returns 17.5 (mirror), back rail 55 between them, four blocks with glides
  eq('CS-604 plinth: front, mirror-image returns, back rail, corner blocks', `${of(k, 'Plinth front')} | ${of(k, 'Plinth return')} | ${of(k, 'Plinth back rail')} | ${count(k, 'Plinth corner block')}`, '1×56.5×3.5×0.75 | 1×17.5×3.5×0.75:left + 1×17.5×3.5×0.75:right | 1×55×3.5×0.75 | 4');
  const e = engineerCase(d, p);
  eq('…glides and T-nuts in the hardware', `${e.fasteners.find((f) => f.name === 'Leveling glides')?.qty} ${e.fasteners.find((f) => f.name === 'T-nuts')?.qty}`, '4 4');

  // Sideboard (stain, shaker): doors 22 × 21.375: hinge stile and latch stile machined differently; rails 21.375 − 4.5 + 0.75 = 17.625
  const sb: CasePiece = { ...newCase('sideboard'), grade: 'stain', species: 'Cherry', frontStyle: 'shaker', finish: 'clear' };
  const sk = caseConstruction(sb);
  eq('CS-604 five-piece doors: a hinge-side and a latch-side stile per door, two rails, a panel', `${count(sk, 'Door stile, hinge side')} ${count(sk, 'Door stile, latch side')} ${count(sk, 'Door rail')} ${count(sk, 'Door panel')}`, '3 3 6 3');
  eq('…the hinge stile carries the cups, the latch stile the knob hole', `${has(sk, 'Door stile, hinge side', /35 mm hinge cup/)} ${has(sk, 'Door stile, latch side', /knob hole/)}`, 'true true');
  // Panel: (21.375 − 4.5 + 0.75) − 1/16 plywood = 17.5625 wide; (22 − 4.5 + 0.75) − 1/16 = 18.1875 high
  eq('…panel and rail sizes', `${of(sk, 'Door rail').split(' + ')[0]} | ${of(sk, 'Door panel').split(' + ')[0]}`, '2×17.625×2.25×0.75 | 1×18.1875×17.5625×0.25');
  eq('…the 4-7/8 five-piece drawer fronts leave a 3/8 panel: said once', sk.checks.filter((c) => /five-piece drawer front/.test(c)).length, 1);
  // Slab doors: hinged left and right are mirror images (cups on the back face, by the hinge edge)
  const slab = caseConstruction({ ...sb, frontStyle: 'slab' });
  eq('CS-604 slab doors by hand: 1 hinged left, 2 hinged right', `${count(slab, 'Door, hinged left')} ${count(slab, 'Door, hinged right')}`, '1 2');
  // Legs as drawn: hanger bolts into inserts in corner blocks, not an apron frame
  const se = engineerCase(sb, p);
  eq('CS-604 legs: four, with corner blocks, hanger bolts and inserts; the joint says so', `${count(sk, 'Leg, tapered')} ${count(sk, 'Leg corner block')} ${se.fasteners.find((f) => f.name === 'Hanger bolts')?.qty} ${se.fasteners.find((f) => f.name === 'Threaded inserts')?.qty} ${se.joints.some((j) => j.label === 'Legs to the case' && /hanger bolt/.test(j.detail) && !/apron/.test(j.detail))}`, '4 4 4 4 true');

  // Inset dresser: a face frame (stiles 29.625, rails 58.5 − 3 + 2 tenons = 57.5, a 3/4 mid rail at each of three rows) and slide spacers at the ends
  const ins = caseConstruction({ ...newCase('dresser'), fronts: 'inset', grade: 'stain', species: 'Cherry' });
  eq('CS-604 inset face frame', `${of(ins, 'Face frame stile')} | ${of(ins, 'Face frame top and bottom rail')} | ${of(ins, 'Face frame mid rail')} | ${count(ins, 'Face frame mid stile')}`, '2×29.625×1.5×0.75 | 2×57.5×1.5×0.75 | 3×57.5×0.75×0.75 | 1');
  eq('…slide spacers where the face frame stile stands proud of the case side (3/4 thick)', ins.components.filter((c) => c.name === 'Slide spacer').every((c) => c.t === 0.75) && count(ins, 'Slide spacer') === 2 + 3 * 2, true);

  // Hand changes in the 3D aren't in the schedule: said, and the set isn't manufacturing-ready
  const edited = engineerCase({ ...d, edits: { 'Top#0': { size: [62, null, null] } } }, p);
  eq('a hand-edited piece isn’t manufacturing-ready, and says why', `${edited.ready} ${/hand change/.test(edited.construction.notDetailed[0] ?? '')}`, 'false true');
  const html = pieceEngineeringHtml({ kind: 'case', name: d.name, size: '60 × 20 × 34', species: 'Walnut', parts: caseParts({ ...d, edits: { 'Top#0': { size: [62, null, null] } } }), e: edited, company: ['Fictional shop'], job: 'Fixture' });
  eq('…the set says NOT MANUFACTURING-READY, and the model views are marked not for manufacture', `${/NOT MANUFACTURING-READY/.test(html)} ${/Not for manufacture/.test(html)}`, 'true true');
  eq('…a complete one says it’s complete', /Manufacturing schedule complete/.test(pieceEngineeringHtml({ kind: 'case', name: d.name, size: '', species: 'Walnut', parts: caseParts(d), e, company: ['x'], job: 'x' })), true);
  eq('component outlines (DXF) carry the marks, bought parts left out', constructionOutlines(e).map((o) => o.id).join(',') === e.components.filter((c) => c.stock !== 'purchased').map((c) => c.mark).join(','), true);

  // The internal manufacturing cost is separate from the selling price: the joinery changes the components and the internal cost, never the estimate
  const dove = engineerCase({ ...d, caseJoinery: 'dovetail' }, p), dowel = engineerCase({ ...d, caseJoinery: 'dowel' }, p);
  eq('selling estimate unchanged by the joinery chosen (dovetail vs dowel)', JSON.stringify(caseEstimate({ ...d, caseJoinery: 'dowel' }, p)), JSON.stringify(caseEstimate({ ...d, caseJoinery: 'dovetail' }, p)));
  eq('…while the components and internal cost follow it', `${of(caseConstruction({ ...d, caseJoinery: 'dowel' }), 'Sub-top') !== of(caseConstruction({ ...d, caseJoinery: 'dovetail' }), 'Sub-top')} ${dove.cost.total !== dowel.cost.total}`, 'true true');
  eq('…and the internal cost says it isn’t the selling price', /not the selling price/.test(e.cost.note), true);
  const bedRef = { ...newBed(), style: 'frame' as const };
  eq('…the same for beds: the rail joint changes the components, not the estimate', `${JSON.stringify(bedEstimate({ ...bedRef, railJoint: 'bolts' }, p)) === JSON.stringify(bedEstimate({ ...bedRef, railJoint: 'hooks' }, p))} ${of(bedConstruction({ ...bedRef, railJoint: 'bolts' }), 'Side rail') !== of(bedConstruction({ ...bedRef, railJoint: 'hooks' }), 'Side rail')}`, 'true true');
}

console.log(`check:construction ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
