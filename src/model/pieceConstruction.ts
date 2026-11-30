// The manufacturing components of a bed or a case piece (CS-603, CS-604): every part the shop makes or
// buys, individually identified (a mark), with its finished size, material, grain, hand (left and right
// where they're mirror images), machining and the joints it takes. The selected construction and
// joinery decide each component and its size: a dadoed bottom is longer than a butted one, a dovetailed
// sub-top runs through the sides, a web frame is four rails with tenons, a shiplapped back is end and
// middle boards, a five-piece door is stiles, rails and a panel.
//
// The placed parts (casePiece.ts, bed.ts) stay the general arrangement: the 3D, the overall drawings and
// the shop's standards for the selling price. These components are what the engineering set, the cut list,
// the material takeoff, the hardware schedule and the internal manufacturing cost use. The sizes are shop
// rules of thumb (stated with each), not an engineering rating; anything not detailed is listed in
// notDetailed, and a piece with any is not manufacturing-ready.
import { caseDrawerSide, caseFronts, caseOpenings, caseSize, caseSlide, CASE_DIMS, DOUBLE_PULL, type CasePiece, type FurnitureStd } from './casePiece';
import { drawerBoxSize, findSlide, tandemFor } from './eagle';
import { bedSize, feetOf, headThick, BED_DIMS, type Bed } from './bed';
import { panelGap } from './joinery';
import { fmt } from '../units';
import { hasComponentChoices } from './componentMaterial';

/** A case construction piece's component (6.6b), matching caseComponent's names for the parts. */
export function constructionComponent(name: string, assembly: string): string | null {
  if (name === 'Top') return 'top';
  if (name === 'Case side') return 'sides';
  if (name === 'Sub-top' || name === 'Case bottom') return 'bottom';
  if (assembly === 'Back') return 'back';
  if (/^Divider/.test(name)) return 'dividers';
  if (assembly === 'Face frame') return 'faceFrame';
  if (/^Door/.test(assembly)) return 'doors';
  if (/^Drawer/.test(assembly) || name === 'Drawer front') return 'drawerFronts';
  if (name === 'Adjustable shelf') return 'shelves';
  if (/^Leg/.test(name)) return 'legs';
  if (assembly === 'Plinth') return 'plinth';
  return null;
}

export interface MfgComponent {
  /** Its mark on the drawings and labels: C1, C2… (case pieces), B1, B2… (beds). */
  mark: string;
  name: string;
  /** What it's part of: Case, Web frame, Drawer box, Door…, with the size where there are several. */
  assembly: string;
  qty: number;
  /** Finished: l along the grain (or the longest way, for sheet and bought parts), w, t. */
  l: number; w: number; t: number;
  material: string;
  stock: 'solid' | 'sheet' | 'purchased';
  grain: string;
  /** Mirror-image parts are listed apart: left and right. */
  hand?: 'left' | 'right';
  machining: string[];
  /** The name the joinery schedule knows it by. */
  join: string;
  note?: string;
}
export interface Construction {
  components: MfgComponent[];
  /** Built assemblies and how many of each; a drawer or door with its front's size and hand. */
  assemblies: { name: string; qty: number; kind?: 'drawer' | 'door'; w?: number; h?: number; hand?: 'left' | 'right' }[];
  /** What isn't detailed here (hand changes, upholstery…): with any, the set isn't manufacturing-ready. */
  notDetailed: string[];
  checks: string[];
  /** The drawer slides the boxes are sized for: the slide, its length, how many pairs. */
  slides?: { name: string; length: number; pairs: number };
}

/**
 * The rear clearance a slide needs behind the drawer box: Eagle's measuring instructions give "up to
 * 1/2"" for Tandem; the shop's standard (drawerRearClearance) is 1/2" for the slides it uses.
 */
const REAR = 0.5;
/** A drawer box sized for its slide from the clear opening (eagle.ts drawerBoxSize: the shop's verified deductions by slide and side thickness). */
const boxFor = (openW: number, openH: number, depth: number, slideId: string, side: number) => drawerBoxSize({ openingW: openW, openingH: openH, depth, side, slideId, rearClearance: REAR });

const fi = (v: number) => fmt(Math.round(v * 16) / 16);
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
type Piece = Omit<MfgComponent, 'mark' | 'qty'> & { qty?: number };

/** Pieces identical in every respect (size, material, grain, hand, machining, joints) counted together; any difference keeps them apart. */
function collect(prefix: string, pieces: Piece[]): MfgComponent[] {
  const out = new Map<string, MfgComponent>();
  for (const p of pieces) {
    const k = JSON.stringify([p.name, p.assembly, r6(p.l), r6(p.w), r6(p.t), p.material, p.stock, p.grain, p.hand ?? '', p.machining, p.join]);
    const g = out.get(k);
    if (g) g.qty += p.qty ?? 1;
    else out.set(k, { ...p, l: r6(p.l), w: r6(p.w), t: r6(p.t), qty: p.qty ?? 1, mark: '' });
  }
  return [...out.values()].map((c, i) => ({ ...c, mark: `${prefix}${i + 1}` }));
}

const DADO = 0.25, SLIDING_DT = 0.375, TENON = 1, STUB = 0.375, GROOVE = 0.375, STILE = 2.25, RAIL = 2.5, BOTTOM_T = 0.25;

/* ---------- Case pieces ---------- */

export function caseConstruction(c: CasePiece, std?: FurnitureStd): Construction {
  const { PLY, BACK, FF, FRONT_T, SETBACK } = CASE_DIMS;
  const { cw, cd, y0, y1, faceZ } = caseSize(c);
  const H = y1 - y0, hw = cw / 2, inner = cw - 2 * PLY;
  const solid = c.grade === 'solid', inset = c.fronts === 'inset', sp = c.species;
  // Solid wood, built one of two ways (6.6b final closeout, owner-approved): traditional (solid case, bottom, sub-top, shiplapped back,
  // dividers) or hybrid (visible solid wood; plywood bottom, sub-top, back and dividers; solid web frames, which their joinery needs).
  // A piece with no method chosen is built as it always was (traditional) and is flagged until one is chosen.
  const trad = solid && (c.solidMethod ?? 'traditional') === 'traditional', hybrid = solid && c.solidMethod === 'hybrid';
  const show = c.grade === 'paint' ? 'Poplar' : sp;
  const sheet = c.grade === 'paint' ? '3/4" paint-grade birch plywood' : `3/4" ${sp.toLowerCase()} veneer plywood`;
  const how = c.caseJoinery ?? (trad ? 'dovetail' : 'dado-rabbet');
  const drawerHow = c.drawerJoinery ?? 'dovetail';
  const mt = c.grade !== 'paint';
  const backT = trad ? 0.5 : BACK, backRabbet = trad ? 0.5 : 0.375;
  const depthIn = cd - FRONT_T - backT;
  const pieces: Piece[] = [];
  const checks: string[] = [];
  const assemblies = new Map<string, Construction['assemblies'][number]>();
  const asm = (name: string, n = 1, more: Omit<Construction['assemblies'][number], 'name' | 'qty'> = {}) => { const a = assemblies.get(name); if (a) a.qty += n; else assemblies.set(name, { name, qty: n, ...more }); };
  const ops = caseOpenings(c);
  // The slide by the piece's choice or the shop's standard; Tandem's version by the side thickness (563H 1/2"–5/8", 563F 3/4")
  const side = caseDrawerSide(c, std), slideId = caseSlide(c, std) === 'tandem' ? tandemFor(side) : 'sidemount', slideRec = findSlide(slideId)!;
  if (c.rows.some((r) => r.type === 'drawer') && (c.drawerJoinery ?? 'dovetail') === 'dovetail' && side > 0.625) checks.push('Eagle dovetail boxes come with 1/2" or 5/8" sides: 3/4" sides (Tandem 563F) need shop-made boxes.');
  const slideUse = { name: slideRec.name, length: 0, pairs: 0 };
  const rowsY = [...new Set(ops.map((o) => o.y0))].filter((y) => y > y0 + 0.01);
  const shelved = c.rows.some((r) => r.type !== 'drawer' && r.shelves);
  const inDados = how === 'dado-rabbet' || how === 'dovetail';
  const k = (d: number, every: number) => Math.max(2, Math.ceil(d / every));
  // Vertical dividers land in dados in what's above and below them: the sub-top, a frame or divider panel, the bottom
  const splitsAt = (y: number) => ops.filter((o) => o.col > 0 && (Math.abs(o.y0 - y) < 0.01 || Math.abs(o.y1 - y) < 0.01)).length;
  const divDados = (y: number) => { const n = splitsAt(y); return n && inDados ? [`${n} × 1/4" dado${n > 1 ? 's' : ''} for the dividers between openings`] : []; };
  const jointWork = (what: string): string[] => how === 'dado-rabbet' ? [`fits 1/4" dados in the sides`]
    : how === 'loose-tenon' ? [`${k(depthIn, 6)} × 10 mm loose-tenon mortises each end`] : how === 'dowel' ? [`${k(depthIn, 4)} × 3/8" dowel holes each end`]
    : how === 'pocket-screw' ? [`${k(depthIn, 6)} pocket holes each end, underside`] : [what];
  asm('Case');

  // Sides: left and right are mirror images (dados, rabbet and pin holes on the inside face)
  const sideWork = [
    ...(how === 'dado-rabbet' ? ['1/4" × 3/4" dados for the bottom and sub-top'] : how === 'dovetail' ? ['through-dovetail pins at the top for the sub-top', `stopped sliding-dovetail socket ${fi(SLIDING_DT)} deep for the bottom`] : how === 'loose-tenon' ? [`${2 * k(depthIn, 6)} × 10 mm loose-tenon mortises (bottom and sub-top)`] : how === 'dowel' ? [`${2 * k(depthIn, 4)} × 3/8" dowel holes (bottom and sub-top)`] : []),
    ...(rowsY.length ? [`${rowsY.length} × 1/4" dado${rowsY.length > 1 ? 's' : ''} for the ${solid ? 'web frames' : 'dividers'}${inDados ? '' : ' (or the same joint as the bottom)'}`] : []),
    `${fi(backRabbet)} × ${fi(trad ? 0.375 : 0.25)} rabbet along the back edge for the back`,
    ...(shelved ? ['5 mm shelf-pin holes at 32 mm in the shelved bays'] : []),
  ];
  for (const hand of ['left', 'right'] as const) pieces.push({ name: 'Case side', assembly: 'Case', l: H, w: cd - FRONT_T, t: PLY, material: solid ? `${sp} (solid, glued up)` : `${sheet}, front edge banded ${show.toLowerCase()}`, stock: solid ? 'solid' : 'sheet', grain: 'vertical (up the side)', hand, machining: sideWork, join: 'Case side' });

  // Bottom and sub-top: their length depends on the case joinery
  const figure8 = solid || c.grade === 'stain' ? Math.max(4, Math.ceil(c.width / 10)) : 0;
  const subTopL = how === 'dovetail' ? cw : inner + (how === 'dado-rabbet' ? 2 * DADO : 0);
  const bottomL = how === 'dovetail' ? inner + 2 * SLIDING_DT : inner + (how === 'dado-rabbet' ? 2 * DADO : 0);
  const caseMat = trad ? `${sp} (solid, glued up)` : hybrid ? '3/4" paint-grade birch plywood' : sheet;
  pieces.push({ name: 'Sub-top', assembly: 'Case', l: subTopL, w: depthIn, t: PLY, material: caseMat, stock: trad ? 'solid' : 'sheet', grain: 'along the width', machining: [...(how === 'dovetail' ? ['through-dovetail tails both ends'] : jointWork('')), ...divDados(y1), ...(figure8 ? [`${figure8} figure-8 recesses along the front and back edges`] : ['screw holes up into the top, slotted across the grain'])], join: 'Case bottom and sub-top' });
  pieces.push({ name: 'Case bottom', assembly: 'Case', l: bottomL, w: depthIn, t: PLY, material: caseMat, stock: trad ? 'solid' : 'sheet', grain: 'along the width', machining: [...(how === 'dovetail' ? [`sliding-dovetail tails both ends, stopped ${fi(FRONT_T)} from the front`] : jointWork('')), ...divDados(y0), ...(c.base === 'plinth' ? ['slotted screw holes to the plinth, across the grain'] : [])], join: 'Case bottom and sub-top' });

  // Back: a plywood panel in the rabbets, or shiplapped boards (solid): end and middle boards machined differently
  const backW = inner + 2 * backRabbet;
  if (!trad) pieces.push({ name: 'Back', assembly: 'Back', l: H, w: backW, t: BACK, material: `1/4" ${c.grade === 'stain' ? `${sp.toLowerCase()} veneer` : 'birch'} plywood`, stock: 'sheet', grain: 'vertical', machining: [], join: 'Back' });
  else {
    const lap = 0.375, gap = 1 / 16, n = Math.max(2, Math.ceil(backW / 5.5)), bw = (backW + (n - 1) * (lap - gap)) / n;
    asm(`Back: ${n} shiplapped boards`);
    const board = (name: string, work: string[], qty = 1, hand?: 'left' | 'right'): Piece => ({ name, assembly: 'Back', qty, l: H, w: bw, t: 0.5, material: `${sp} (solid)`, stock: 'solid', grain: 'vertical', ...(hand ? { hand } : {}), machining: [...work, 'screwed once at the top and bottom'], join: 'Back' });
    pieces.push(board('Back board, end', ['3/8" × 1/4" rabbet along the right edge, back face'], 1, 'left'));
    if (n > 2) pieces.push(board('Back board, middle', ['3/8" × 1/4" rabbet along the left edge, front face', '3/8" × 1/4" rabbet along the right edge, back face'], n - 2));
    pieces.push(board('Back board, end', ['3/8" × 1/4" rabbet along the left edge, front face'], 1, 'right'));
  }

  // Between the rows: web frames (solid: four rails, mortise and tenon) or plywood divider panels
  const frameL = inner + (inDados ? 2 * DADO : 0);
  for (const y of rowsY) {
    if (solid) {
      asm('Web frame');
      pieces.push({ name: 'Web frame front rail', assembly: 'Web frame', l: frameL, w: RAIL, t: PLY, material: `${sp} (solid)`, stock: 'solid', grain: 'along the length', machining: ['2 × 1/4" mortises for the side rails, 1-1/16" deep', ...(inDados ? ['ends fit the side dados'] : jointWork('')), ...divDados(y)], join: 'Web frame' });
      pieces.push({ name: 'Web frame back rail', assembly: 'Web frame', l: frameL, w: RAIL, t: PLY, material: 'Poplar (secondary)', stock: 'solid', grain: 'along the length', machining: ['2 × 1/4" mortises for the side rails, 1-1/16" deep', ...(inDados ? ['ends fit the side dados'] : jointWork('')), ...divDados(y)], join: 'Web frame' });
      pieces.push({ name: 'Web frame side rail', assembly: 'Web frame', qty: 2, l: depthIn - 2 * RAIL + 2 * TENON, w: RAIL, t: PLY, material: 'Poplar (secondary)', stock: 'solid', grain: 'along the length', machining: ['1/4" × 1" tenons both ends (glued at the front only)'], join: 'Web frame' });
    } else pieces.push({ name: 'Divider between rows', assembly: 'Case', l: frameL, w: depthIn, t: PLY, material: `${sheet}, front edge banded`, stock: 'sheet', grain: 'along the width', machining: [...(inDados ? ['ends fit the side dados'] : jointWork('')), ...divDados(y)], join: 'Web frame' });
  }
  // Within split rows: vertical dividers, each at its own row's height
  for (const o of ops.filter((x) => x.col > 0)) pieces.push({ name: 'Divider between openings', assembly: 'Case', l: o.y1 - o.y0 - PLY + (inDados ? 2 * DADO : 0), w: depthIn, t: PLY, material: trad ? `${show} (solid)` : `${sheet}, front edge banded`, stock: trad ? 'solid' : 'sheet', grain: 'vertical', machining: [inDados ? 'ends fit 1/4" dados in the frame or panel above and below' : 'screwed through the frames above and below'], join: 'Divider' });

  // Face frame (inset fronts): stiles, top and bottom rails, a rail at each row, a mid stile at each split
  if (inset) {
    asm('Face frame');
    const railL = cw - 2 * FF + (mt ? 2 * TENON : 0);
    const joint = mt ? ['1/4" × 1" tenons both ends'] : ['2 pocket holes each end, back face'];
    pieces.push({ name: 'Face frame stile', assembly: 'Face frame', qty: 2, l: H, w: FF, t: FRONT_T, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: mt ? [`${2 + rowsY.length} mortises for the rails`] : [], join: 'Face frame stile' });
    pieces.push({ name: 'Face frame top and bottom rail', assembly: 'Face frame', qty: 2, l: railL, w: FF, t: FRONT_T, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: joint, join: 'Face frame top and bottom rail' });
    for (const _y of rowsY) { void _y; pieces.push({ name: 'Face frame mid rail', assembly: 'Face frame', l: railL, w: PLY, t: FRONT_T, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: joint, join: 'Face frame top and bottom rail' }); }
    for (const o of ops.filter((x) => x.col > 0)) {
      const top = o.y1 >= y1 - 0.01 ? FF : PLY / 2, bot = o.y0 <= y0 + 0.01 ? FF : PLY / 2;
      pieces.push({ name: 'Face frame mid stile', assembly: 'Face frame', l: o.y1 - o.y0 - top - bot + (mt ? 2 * TENON : 0), w: PLY, t: FRONT_T, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: joint, join: 'Face frame stile' });
    }
  }

  // Top: solid, glued up, fastened so it can move
  const boards = Math.max(1, Math.ceil(c.depth / 5));
  pieces.push({ name: 'Top', assembly: 'Top', l: c.width, w: c.depth, t: c.topT, material: `${show} (solid), glued up from ${boards} board${boards > 1 ? 's' : ''} about ${fi(c.depth / boards)} wide`, stock: 'solid', grain: 'along the width', machining: [], join: 'Top' });

  // Fronts and doors (caseFronts): slab, or five-piece (stiles, rails, panel)
  const shaker = c.frontStyle === 'shaker';
  const frontMat = `${c.grade === 'paint' ? 'Poplar' : sp} (solid)`;
  const panelMat = solid ? `${sp} (solid), 1/2" rabbeted to a 1/4" tongue` : c.grade === 'stain' ? `1/4" ${sp.toLowerCase()} veneer plywood` : '1/4" MDF';
  const panelT = solid ? 0.5 : 0.25;
  const fivePiece = (label: string, w: number, h: number, stileWork: [string[], string[]], hand?: 'left' | 'right', holes: { x: number; y: number }[] = [], word = 'knob') => {
    const pw = w - 2 * STILE + 2 * GROOVE, ph = h - 2 * STILE + 2 * GROOVE;
    const gapW = solid ? 2 * panelGap(pw, sp).eachSide : 1 / 16;
    // Knob or pull holes (CS-615): each on the part it passes through, placed from that part's own edges
    const px0 = STILE - GROOVE + gapW / 2, py0 = STILE - GROOVE + 1 / 32;
    const onStile = holes.filter((q) => q.x < STILE || q.x > w - STILE), onRail = holes.filter((q) => !onStile.includes(q) && (q.y < STILE || q.y > h - STILE)), onPanel = holes.filter((q) => !onStile.includes(q) && !onRail.includes(q));
    const hole = (n: number, at: string) => `${n} ${word} hole${n > 1 ? 's' : ''} through, ${at}`;
    const stileHoles = (left: boolean) => { const q = onStile.filter((x) => (x.x < STILE) === left); return q.length ? [hole(q.length, `${q.map((x) => fi(h - x.y)).join(', ')} down from the top, centered on the stile`)] : []; };
    const railHoles = (top: boolean) => { const q = onRail.filter((x) => (x.y > h - STILE) === top); return q.length ? [hole(q.length, `${q.map((x) => fi(x.x - STILE + STUB)).join(', ')} from the rail’s left end, centered on the rail`)] : []; };
    const panelHoles = onPanel.length ? [hole(onPanel.length, `${onPanel.map((x) => fi(x.x - px0)).join(' and ')} from the panel’s left edge, ${fi(onPanel[0].y - py0)} up from its bottom edge`)] : [];
    if (h - 2 * STILE < 1.5) checks.push(`A five-piece ${label.toLowerCase()} ${fi(h)} high leaves a panel only ${fi(Math.max(0, h - 2 * STILE))} tall between 2-1/4" rails: use narrower rails or a slab front there.`);
    const groove = '1/4" × 3/8" groove along the inside edge';
    // Door stiles differ (hinge cups on one, the knob hole on the other); a drawer front's two are alike
    const door = stileWork[0].length > 0 || stileWork[1].length > 0;
    for (const [side, work, left] of [['hinge side', stileWork[0], true], ['latch side', stileWork[1], false]] as const) pieces.push({ name: door ? `${label} stile, ${side}` : onStile.length ? `${label} stile, ${left ? 'left' : 'right'}` : `${label} stile`, assembly: `${label} ${fi(w)} × ${fi(h)}${hand ? `, hinged ${hand}` : ''}`, l: h, w: STILE, t: FRONT_T, material: frontMat, stock: 'solid', grain: 'along the length', machining: [groove, ...work, ...(door ? [] : stileHoles(left))], join: label });
    for (const top of onRail.length ? [true, false] : [true]) pieces.push({ name: onRail.length ? `${label} rail, ${top ? 'top' : 'bottom'}` : `${label} rail`, assembly: `${label} ${fi(w)} × ${fi(h)}${hand ? `, hinged ${hand}` : ''}`, qty: onRail.length ? 1 : 2, l: w - 2 * STILE + 2 * STUB, w: STILE, t: FRONT_T, material: frontMat, stock: 'solid', grain: 'along the length', machining: [groove, '3/8" stub tenons both ends', ...railHoles(top)], join: label });
    pieces.push({ name: `${label} panel`, assembly: `${label} ${fi(w)} × ${fi(h)}${hand ? `, hinged ${hand}` : ''}`, l: ph - 1 / 16, w: pw - gapW, t: panelT, material: panelMat, stock: solid ? 'solid' : 'sheet', grain: 'vertical', machining: [...(solid ? [onPanel.length ? `floats: ${fi(gapW / 2)} each side; the ${word} hole pins it on that line, so it moves from there` : `floats: ${fi(gapW / 2)} each side, pinned at the middle of the top and bottom only`] : ['glued in']), ...panelHoles], join: label });
  };
  for (const f of caseFronts(c)) {
    const pulls = c.hardware === 'none' ? 0 : f.kind === 'drawer' ? (f.w > DOUBLE_PULL ? 2 : 1) : 1;
    const word = c.hardware === 'pulls' ? 'pull' : 'knob';
    if (f.kind === 'drawer') {
      const holes = pulls ? [`${pulls} ${word} hole${pulls > 1 ? 's' : ''} through, ${pulls > 1 ? `${fi(f.w / 4)} in from each end` : 'centered'}, ${fi(f.h / 2)} down`] : [];
      asm(`Drawer ${fi(f.w)} × ${fi(f.h)}`, 1, { kind: 'drawer', w: r6(f.w), h: r6(f.h) });
      if (shaker) fivePiece('Drawer front', f.w, f.h, [[], []], undefined, pulls ? (pulls > 1 ? [f.w / 4, (3 * f.w) / 4] : [f.w / 2]).map((x) => ({ x, y: f.h / 2 })) : [], word);
      else pieces.push({ name: 'Drawer front', assembly: `Drawer ${fi(f.w)} × ${fi(f.h)}`, l: f.w, w: f.h, t: FRONT_T, material: frontMat, stock: 'solid', grain: 'along the length (across the front)', machining: [...holes, ...(inset ? ['fitted to its opening with 3/32" reveals'] : [])], join: 'Drawer front' });
      // The drawer box: clear opening less slide room; bought dovetailed boxes, or shop-made by the joinery chosen
      const o = f.o;
      const sideIn = (x: number) => (Math.abs(Math.abs(x) - hw) < 0.01 ? (inset ? FF : PLY) : PLY / 2);
      const clearW = o.x1 - o.x0 - sideIn(o.x0) - sideIn(o.x1);
      const clearH = o.y1 - o.y0 - (o.y1 >= y1 - 0.01 ? (inset ? FF : PLY) : PLY / 2) - (o.y0 <= y0 + 0.01 ? (inset ? FF : PLY) : PLY / 2);
      // Sized for the chosen slide and side thickness from the clear opening (CS-612), its length the longest that fits
      const box = boxFor(clearW, clearH, depthIn, slideId, side);
      const bw = box.w, bh = box.h, depth = box.d;
      slideUse.length = depth; slideUse.pairs++;
      if (!depth) checks.push(`The case is too shallow for any ${slideRec.name} length (${fi(depthIn)} clear inside).`);
      const boxAsm = `Drawer ${fi(f.w)} × ${fi(f.h)}`;
      if (drawerHow === 'dovetail') pieces.push({ name: 'Drawer box (Eagle dovetail, purchased)', assembly: boxAsm, l: bw, w: bh, t: depth, material: `Eagle dovetail drawer box, ${fi(side)} sides`, stock: 'purchased', grain: 'n/a', machining: [`order ${fi(bw)} W × ${fi(bh)} H × ${depth}" D, for ${slideRec.name}`, box.notch], join: 'Drawer box side' });
      else {
        const BOX_T = side;
        const boxMat = c.grade === 'paint' ? `${fi(side)} Baltic birch plywood` : `Maple (solid), ${fi(side)}`;
        const stock = c.grade === 'paint' ? 'sheet' as const : 'solid' as const;
        const groove = `1/4" × 1/4" groove 1/2" up for the bottom`;
        pieces.push({ name: 'Drawer box side', assembly: boxAsm, qty: 2, l: depth, w: bh, t: BOX_T, material: boxMat, stock, grain: 'along the length', machining: [groove, ...(drawerHow === 'rabbet-pinned' ? ['1/4" × 1/2" rabbets both ends, inside face'] : ['2 × 3/8" dowel holes through each end'])], join: 'Drawer box side' });
        pieces.push({ name: 'Drawer box front and back', assembly: boxAsm, qty: 2, l: drawerHow === 'rabbet-pinned' ? bw - 2 * (BOX_T - 0.25) : bw - 2 * BOX_T, w: bh, t: BOX_T, material: boxMat, stock, grain: 'along the length', machining: [groove, ...(drawerHow === 'dowel' ? ['2 × 3/8" dowel holes in each end'] : [])], join: 'Drawer box side' });
        pieces.push({ name: 'Drawer box bottom', assembly: boxAsm, l: bw - 2 * BOX_T + 2 * 0.25 - 1 / 16, w: depth - 2 * BOX_T + 2 * 0.25 - 1 / 16, t: BOTTOM_T, material: '1/4" plywood', stock: 'sheet', grain: 'along the width', machining: [], join: 'Drawer box side' });
      }
      if (inset && Math.min(Math.abs(Math.abs(o.x0) - hw), Math.abs(Math.abs(o.x1) - hw)) < 0.01) pieces.push({ name: 'Slide spacer', assembly: boxAsm, qty: (Math.abs(Math.abs(o.x0) - hw) < 0.01 ? 1 : 0) + (Math.abs(Math.abs(o.x1) - hw) < 0.01 ? 1 : 0), l: depth, w: 2, t: FF - PLY, material: 'Poplar (secondary)', stock: 'solid', grain: 'along the length', machining: ['screwed to the case side, flush with the face frame opening'], join: 'Case side' });
    } else {
      const hinge: 'left' | 'right' = f.knob > 0 ? 'left' : 'right';
      const label = 'Door';
      const cups = inset ? [`2 butt-hinge mortises on the ${hinge} edge, 3" from the top and bottom`] : [`2 × 35 mm hinge cup bores, 1/2" deep, 22 mm from the ${hinge} edge, 3" from the top and bottom (back face)`];
      const hole = pulls ? [`${word} hole through, 1-1/2" from the ${hinge === 'left' ? 'right' : 'left'} edge, ${fi(Math.min(4, f.h / 3))} down`] : [];
      asm(`Door ${fi(f.w)} × ${fi(f.h)}, hinged ${hinge}`, 1, { kind: 'door', w: r6(f.w), h: r6(f.h), hand: hinge });
      if (shaker) fivePiece(label, f.w, f.h, [cups.map((x) => x.replace(/ (on|from) the (left|right) edge/, ' $1 the outer edge')), hole.map((x) => x.replace(/ from the (left|right) edge/, ' from the outer edge'))], hinge);
      else pieces.push({ name: `Door, hinged ${hinge}`, assembly: `Door ${fi(f.w)} × ${fi(f.h)}, hinged ${hinge}`, l: f.h, w: f.w, t: FRONT_T, material: frontMat, stock: 'solid', grain: 'vertical', hand: hinge, machining: [...cups, ...hole], join: 'Door' });
    }
  }

  // Adjustable shelves, each at its bay's width
  c.rows.forEach((r, i) => {
    if (r.type === 'drawer' || !r.shelves) return;
    for (const o of ops.filter((x) => x.row === i)) for (let s = 0; s < r.shelves; s++) pieces.push({ name: 'Adjustable shelf', assembly: 'Shelves', l: o.x1 - o.x0 - (o.col ? PLY / 2 : PLY) - (o.col < r.split - 1 ? PLY / 2 : PLY), w: depthIn - 0.25, t: PLY, material: solid ? `${sp} (solid, glued up)` : `${sheet}, front edge banded`, stock: solid ? 'solid' : 'sheet', grain: 'along the length', machining: [], join: 'Adjustable shelf' });
  });

  // Base: a mitered plinth (front, two mirror-image returns, a back rail, corner blocks with glides) or four legs on corner blocks
  if (c.base === 'plinth' && c.baseH > 0) {
    asm('Plinth');
    const px = hw - SETBACK, back = faceZ - cd, pz1 = faceZ - SETBACK - (inset ? 0 : FRONT_T);
    const mat = `${c.grade === 'paint' ? 'Poplar' : sp} (solid)`;
    pieces.push({ name: 'Plinth front', assembly: 'Plinth', l: 2 * px, w: c.baseH, t: PLY, material: mat, stock: 'solid', grain: 'along the length', machining: ['45° miters both ends'], join: 'Plinth' });
    for (const hand of ['left', 'right'] as const) pieces.push({ name: 'Plinth return', assembly: 'Plinth', l: pz1 - back, w: c.baseH, t: PLY, material: mat, stock: 'solid', grain: 'along the length', hand, machining: ['45° miter at the front end, square at the back'], join: 'Plinth' });
    pieces.push({ name: 'Plinth back rail', assembly: 'Plinth', l: 2 * px - 2 * PLY, w: c.baseH, t: PLY, material: 'Poplar (secondary)', stock: 'solid', grain: 'along the length', machining: ['square ends, glued and screwed between the returns'], join: 'Plinth' });
    pieces.push({ name: 'Plinth corner block', assembly: 'Plinth', qty: 4, l: c.baseH - 0.25, w: 1.5, t: 1.5, material: 'Poplar (secondary)', stock: 'solid', grain: 'vertical', machining: ['T-nut for a leveling glide in the bottom end', 'slotted screw hole up into the case bottom'], join: 'Plinth' });
  } else if (c.base === 'legs' && c.baseH > 0) {
    asm('Legs');
    const s = c.legSize, tz = Math.max(0.75, s * 0.55);
    pieces.push({ name: `Leg${c.leg === 'tapered' ? ', tapered' : c.leg === 'turned' ? ', turned' : ''}`, assembly: 'Legs', qty: 4, l: c.baseH, w: s, t: s, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: [...(c.leg === 'tapered' ? [`tapered on the two inside faces to ${fi(tz)} at the floor`] : c.leg === 'turned' ? ['turned between centers'] : []), '5/16" pilot hole in the top end for a hanger bolt'], join: 'Leg' });
    pieces.push({ name: 'Leg corner block', assembly: 'Legs', qty: 4, l: 3, w: 3, t: 1.5, material: 'Poplar (secondary)', stock: 'solid', grain: 'along the length', machining: ['5/16-18 threaded insert', 'glued and screwed under the case bottom corner'], join: 'Leg' });
  }

  const notDetailed = handChanges(c);
  // A solid piece must have its construction method chosen before it's released (an older piece isn't migrated silently)
  if (solid && !c.solidMethod) notDetailed.push('The solid-wood construction method isn’t chosen: visible solid wood with plywood secondary parts (hybrid), or traditional solid wood. Choose it in the piece’s editor before release; until then it’s built as traditional solid wood.');
  // Materials by component (6.6b): a chosen species or grain carried onto each piece of that component
  const chosen = hasComponentChoices(c.components) ? pieces.map((pc) => {
    const k = constructionComponent(pc.name, pc.assembly);
    const ch = k ? c.components?.[k] : undefined;
    if (!ch || pc.stock === 'purchased' || /secondary/i.test(pc.material)) return pc;
    const sp2 = ch.species?.trim();
    const material = sp2 ? (pc.stock === 'solid' ? `${sp2} (solid)` : `${pc.t <= 0.25 ? '1/4"' : '3/4"'} ${sp2.toLowerCase()} veneer plywood`) : pc.material;
    // A grain choice changes the grain only, never the sizes (machining, joinery and hardware read them)
    return ch.grain === 'width' ? { ...pc, material, grain: `across the part (chosen)${pc.stock === 'sheet' ? ': face veneer' : ''}` } : { ...pc, material };
  }) : pieces;
  return { components: collect('C', chosen), assemblies: [...assemblies.values()], notDetailed, checks: [...new Set(checks)], ...(slideUse.pairs ? { slides: slideUse } : {}) };
}

/** Hand changes in the 3D (pieceEdits.ts) aren't carried into the components: said, so the set isn't taken as complete. */
function handChanges(p: { edits?: Record<string, unknown>; added?: unknown[] }): string[] {
  const n = Object.keys(p.edits ?? {}).length, a = p.added?.length ?? 0;
  return [...(n ? [`${n} hand change${n > 1 ? 's' : ''} to parts in the 3D (moved, resized, hidden or profiled): not in this schedule; detail ${n > 1 ? 'them' : 'it'} before cutting`] : []), ...(a ? [`${a} part${a > 1 ? 's' : ''} added by hand in the 3D: not in this schedule; detail ${a > 1 ? 'them' : 'it'} before cutting`] : [])];
}

/* ---------- Beds ---------- */

export function bedConstruction(b: Bed, std?: FurnitureStd): Construction {
  const { BORDER, SETBACK, LEG, RAIL_T, RAIL_H, PLY } = BED_DIMS;
  const { W, L, innerW } = bedSize(b);
  const hw = W / 2, sp = b.species, show = b.grade === 'paint' ? 'Poplar' : sp, solid = b.grade === 'solid';
  const secondary = 'Poplar (secondary)';
  const sheet = b.grade === 'stain' ? `3/4" ${sp.toLowerCase()} veneer plywood` : '3/4" birch plywood';
  const rail = b.railJoint ?? 'hooks';
  const pieces: Piece[] = [];
  const checks: string[] = [];
  const notDetailed = handChanges(b);
  let bedSlides: Construction['slides'];
  const assemblies = new Map<string, Construction['assemblies'][number]>();
  const asm = (name: string, n = 1, more: Omit<Construction['assemblies'][number], 'name' | 'qty'> = {}) => { const a = assemblies.get(name); if (a) a.qty += n; else assemblies.set(name, { name, qty: n, ...more }); };
  const onBed = b.headboard !== 'none' && b.headMount === 'bed';
  const railFix = rail === 'hooks' ? 'mortise for the bed-rail hook’s slotted plate, flush' : rail === 'bolts' ? '3/8" bed-bolt hole through, 1-1/4" counterbore on the outside face for a cap' : 'bracket screw holes';
  const railEnd = rail === 'hooks' ? 'hook plate mortised into each end, flush' : rail === 'bolts' ? '1/2" alignment tenon each end; 1" barrel-nut hole 2" from each end, bolt hole into the end' : 'bracket screw holes each end, inside face';
  const tenon = (t: number) => (b.grade === 'paint' ? ['3 × 3/8" dowel holes each end'] : [`tenons both ends, ${fi(Math.round((t / 3) * 16) / 16)} thick × 1-1/4" long`]);
  const tenonL = b.grade === 'paint' ? 0 : 1.25;

  if (b.style === 'frame') {
    const legH = Math.max(b.deckH + 4, b.footboard ? b.footH : 0);
    const ry0 = b.deckH - 3.5, ry1 = ry0 + RAIL_H;
    const sideL = L - 2 * LEG;
    asm('Bed frame');
    // Posts and legs: left and right are mirror images (the side-rail fitting and mortises face the bed)
    const headPost = onBed, footPost = b.footboard;
    for (const hand of ['left', 'right'] as const) {
      pieces.push({ name: headPost ? 'Headboard post' : 'Leg, head end', assembly: headPost ? 'Headboard' : 'Bed frame', l: headPost ? b.headH : legH, w: LEG, t: LEG, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', hand, machining: [`side-rail fitting on the inside face at ${fi(ry0)}–${fi(ry1)} up: ${railFix}`, ...(headPost ? ['mortises for the headboard rails; 1/4" × 1/2" panel groove between them'] : ['mortise for the head end rail'])], join: headPost ? 'Headboard post' : 'Leg' });
      pieces.push({ name: footPost ? 'Footboard post' : 'Leg, foot end', assembly: footPost ? 'Footboard' : 'Bed frame', l: legH, w: LEG, t: LEG, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', hand, machining: [`side-rail fitting on the inside face at ${fi(ry0)}–${fi(ry1)} up: ${railFix}`, 'mortise for the foot end rail', ...(footPost ? ['mortise for the footboard top rail; panel groove between'] : [])], join: footPost ? 'Footboard post' : 'Leg' });
    }
    pieces.push({ name: 'Side rail', assembly: 'Bed frame', qty: 2, l: sideL + (rail === 'bolts' ? 2 * 0.5 : 0), w: RAIL_H, t: RAIL_T, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: [railEnd, `ledger screw holes along the inside face, ledger top ${fi(b.deckH - 0.75 - ry0)} up from the rail bottom`], join: 'Side rail' });
    // Slat ledgers on the side rails (CS-603), and slats that bear on them
    pieces.push({ name: 'Slat ledger', assembly: 'Bed frame', qty: 2, l: sideL, w: 1.5, t: 1, material: secondary, stock: 'solid', grain: 'along the length', machining: ['countersunk screw holes every 8"'], join: 'Slat ledger' });
    const n = Math.ceil((L - 2 * LEG) / 6);
    const slatL = W - 2 * RAIL_T - 0.25;
    pieces.push({ name: 'Slat', assembly: 'Bed frame', qty: n, l: slatL, w: 3.5, t: 0.75, material: secondary, stock: 'solid', grain: 'along the length', machining: ['one screw hole at one end (the other end free)'], join: 'Slat' });
    const bearing = slatL / 2 - (hw - RAIL_T - 1);
    if (bearing < 0.75) checks.push(`Slats bear only ${fi(bearing)} on the ledgers: lengthen them or widen the ledgers.`);
    // The foot end rail (and the head one when the headboard isn't on the bed)
    for (const end of onBed ? ['foot'] : ['head', 'foot']) pieces.push({ name: `End rail, ${end}`, assembly: end === 'foot' && b.footboard ? 'Footboard' : 'Bed frame', l: W - 2 * LEG + 2 * tenonL, w: RAIL_H, t: RAIL_T, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: [...tenon(RAIL_T), ...(end === 'foot' && b.footboard ? ['1/4" × 1/2" groove along the top edge for the footboard'] : [])], join: 'End rail' });
    // Center support for a wide bed: a rail on two legs (CS-603), hung from the end rails
    if (innerW > 50) {
      asm('Center support');
      pieces.push({ name: 'Center rail', assembly: 'Center support', l: sideL, w: 3.5, t: 1.5, material: secondary, stock: 'solid', grain: 'along the length', machining: ['steel center-rail hanger bracket at each end', `2 hanger-bolt holes for the legs, at ${fi(L / 3)} and ${fi((2 * L) / 3)}`], join: 'Center support' });
      pieces.push({ name: 'Center support leg', assembly: 'Center support', qty: 2, l: b.deckH - 0.75 - 3.5, w: 2.5, t: 2.5, material: secondary, stock: 'solid', grain: 'along the length', machining: ['5/16" hanger bolt into the top end', 'glide in the bottom end'], join: 'Center support' });
    }
    // Footboard: frame and panel above the foot end rail, or a solid rail where there isn't room for a panel
    if (b.footboard) {
      asm('Footboard');
      const above = b.footH - 1 - ry1, span = W - 2 * LEG;
      if (above < 7) {
        pieces.push({ name: 'Footboard top rail', assembly: 'Footboard', l: span + 2 * tenonL, w: Math.max(1.5, above), t: BED_DIMS.HB_T, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: tenon(BED_DIMS.HB_T), join: 'Footboard panel' });
        checks.push(`The footboard rises only ${fi(above)} above the end rail: there's no room for a panel, so it's a solid rail; raise the footboard for a paneled one.`);
      } else framePanel('Footboard', span, above, 3, 0, BED_DIMS.HB_T, true);
    }
  } else if (b.style === 'feet') {
    const f = feetOf(b), t = f.railT, ry0 = b.deckH - f.railH;
    asm('Bed frame');
    pieces.push({ name: 'Side rail', assembly: 'Bed frame', qty: 2, l: L, w: f.railH, t, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: [rail === 'bolts' ? '3/8" bed-bolt hole and 1" barrel-nut hole at each end' : rail === 'hooks' ? 'hook plates mortised into the inside face at each end' : 'bracket screw holes each end, inside face'], join: 'Side rail' });
    pieces.push({ name: 'End rail', assembly: 'Bed frame', qty: 2, l: W - 2 * t, w: f.railH, t, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: [rail === 'hooks' ? 'slotted plates mortised into each end' : rail === 'bolts' ? 'bolt holes into each end' : 'bracket screw holes each end'], join: 'End rail' });
    // Deck cleats on all four rails (CS-603): two along the sides, two across the ends between them
    pieces.push({ name: 'Deck cleat, side', assembly: 'Bed frame', qty: 2, l: L - 2 * t, w: 1.5, t: 1.5, material: secondary, stock: 'solid', grain: 'along the length', machining: ['countersunk screw holes every 8"'], join: 'Deck cleat' });
    pieces.push({ name: 'Deck cleat, end', assembly: 'Bed frame', qty: 2, l: W - 2 * t - 3, w: 1.5, t: 1.5, material: secondary, stock: 'solid', grain: 'along the length', machining: ['countersunk screw holes every 8"'], join: 'Deck cleat' });
    const two = innerW > 50;
    pieces.push({ name: 'Deck panel', assembly: 'Bed frame', qty: two ? 2 : 1, l: L - 2 * t, w: two ? (W - 2 * t) / 2 : W - 2 * t, t: PLY, material: sheet, stock: 'sheet', grain: 'along the length', machining: ['about six 1" vent holes'], join: 'Deck' });
    if (two) {
      asm('Center support');
      pieces.push({ name: 'Center support', assembly: 'Center support', l: L - 2 * t, w: 3.5, t: 1.5, material: secondary, stock: 'solid', grain: 'along the length', machining: ['ends into the end rails (pocket screws or brackets)', '2 hanger-bolt holes for the feet'], join: 'Center support' });
      pieces.push({ name: 'Center support foot', assembly: 'Center support', qty: 2, l: b.deckH - PLY - 3.5, w: 3, t: 3, material: secondary, stock: 'solid', grain: 'along the length', machining: ['5/16" hanger bolt into the top end', 'glide in the bottom end'], join: 'Center support' });
    }
    pieces.push({ name: 'Foot', assembly: 'Bed frame', qty: 4, l: Math.max(0.5, ry0), w: f.footW, t: f.footW, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: ['3/8" hanger bolt into the top end; corner bracket'], join: 'Foot' });
  } else {
    // Platform: a deck of plywood panels banded in solid, on a set-back base box with a spine and cross supports
    asm('Platform');
    const deckY = b.deckH - PLY, headBand = !onBed;
    const deckW = W - 2 * BORDER, deckL = L - BORDER * (headBand ? 2 : 1), two = deckW > 48;
    pieces.push({ name: 'Deck panel', assembly: 'Deck', qty: two ? 2 : 1, l: deckL, w: two ? deckW / 2 : deckW, t: PLY, material: sheet, stock: 'sheet', grain: 'along the length', machining: [two ? 'the seam lands on the center spine' : '', 'about six 1" vent holes'].filter(Boolean), join: 'Deck' });
    pieces.push({ name: 'Deck edge band, foot', assembly: 'Deck', qty: headBand ? 2 : 1, l: W, w: BORDER, t: PLY, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: ['glued to the deck edge (biscuits or a spline)'], join: 'Deck' });
    pieces.push({ name: 'Deck edge band, side', assembly: 'Deck', qty: 2, l: deckL, w: BORDER, t: PLY, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: ['glued to the deck edge (biscuits or a spline)'], join: 'Deck' });
    pieces.push({ name: 'Mattress stop, foot', assembly: 'Deck', l: W, w: 1.5, t: 0.75, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: ['screwed down into the band'], join: 'Deck' });
    pieces.push({ name: 'Mattress stop, side', assembly: 'Deck', qty: 2, l: L - 0.75, w: 1.5, t: 0.75, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: ['screwed down into the band'], join: 'Deck' });
    const bx = hw - SETBACK, bz0 = onBed ? 0 : 1, bz1 = L - SETBACK, bh = deckY, run = bz1 - bz0;
    const sides = b.drawers > 0 ? (b.drawerSides === 'both' ? ['left', 'right'] : [b.drawerSides]) : [];
    const fw = (run - 2 * PLY - 2) / Math.max(1, b.drawers) - 0.125, fh = Math.max(3, bh - 2);
    for (const hand of ['left', 'right'] as const) pieces.push({ name: 'Base side', assembly: 'Base', l: run, w: bh, t: PLY, material: solid ? `${sp} (solid, glued up)` : sheet, stock: solid ? 'solid' : 'sheet', grain: 'along the length', hand, machining: sides.includes(hand) ? [`${b.drawers} drawer cut-out${b.drawers > 1 ? 's' : ''} ${fi(fw - 1)} × ${fi(fh - 1)}`] : [], join: 'Base side' });
    pieces.push({ name: 'Base end', assembly: 'Base', qty: 2, l: 2 * bx - 2 * PLY, w: bh, t: PLY, material: solid ? `${sp} (solid, glued up)` : sheet, stock: solid ? 'solid' : 'sheet', grain: 'along the length', machining: ['glued and screwed between the sides'], join: 'Base end' });
    pieces.push({ name: 'Center spine', assembly: 'Base', l: run - 2 * PLY, w: bh, t: PLY, material: sheet, stock: 'sheet', grain: 'along the length', machining: ['screwed through the ends'], join: 'Center spine' });
    // Cross supports from the spine to each side; on a side with drawers, they're the drawer pockets' walls
    const half = bx - PLY - PLY / 2;
    for (const hand of ['left', 'right'] as const) {
      const n = sides.includes(hand) ? b.drawers + 1 : Math.max(1, Math.round(run / 24) - 1);
      pieces.push({ name: sides.includes(hand) ? 'Drawer pocket wall' : 'Cross support', assembly: 'Base', qty: n, l: half, w: bh, t: PLY, material: sheet, stock: 'sheet', grain: 'along the length', machining: sides.includes(hand) ? ['drawer-slide mounting line'] : [], join: 'Center spine' });
    }
    if (sides.length) {
      asm(`Under-bed drawer ${fi(fw)} × ${fi(fh)}`, b.drawers * sides.length, { kind: 'drawer', w: r6(fw), h: r6(fh) });
      pieces.push({ name: 'Drawer front', assembly: `Under-bed drawer ${fi(fw)} × ${fi(fh)}`, qty: b.drawers * sides.length, l: fw, w: fh, t: 0.75, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: ['finger pull or a pull to be selected'], join: 'Drawer front' });
      // Boxes for the shop's furniture slide (Tandem by default; CS-612): from the cut-out, the pocket's depth. Eagle boxes: 1/2" or 5/8" sides
      const bSide = Math.min(0.625, std?.furnitureDrawerSide ?? 0.5), bId = (std?.furnitureSlide ?? 'tandem') === 'tandem' ? tandemFor(bSide) : 'sidemount';
      const bb = boxFor(fw - 1, fh - 1, half, bId, bSide);
      bedSlides = { name: findSlide(bId)!.name, length: bb.d, pairs: b.drawers * sides.length };
      pieces.push({ name: 'Drawer box (Eagle dovetail, purchased)', assembly: `Under-bed drawer ${fi(fw)} × ${fi(fh)}`, qty: b.drawers * sides.length, l: bb.w, w: bb.h, t: bb.d, material: `Eagle dovetail drawer box, ${fi(bSide)} sides`, stock: 'purchased', grain: 'n/a', machining: [`order ${fi(bb.w)} W × ${fi(bb.h)} H × ${bb.d}" D, for ${findSlide(bId)!.name}`, bb.notch], join: 'Drawer box' });
    }
  }

  // Headboard: frame and panel (between the posts on a frame bed, or with its own stiles), a slab, or an upholstered back
  if (b.headboard !== 'none') {
    asm('Headboard');
    const ht = headThick(b), over = b.style === 'frame' && onBed ? 0 : b.headOver ?? 0;
    const y0 = b.headMount === 'wall' ? b.deckH + 2 : b.style === 'platform' ? 0 : b.style === 'feet' ? (feetOf(b).headToFloor ? 0 : b.deckH - feetOf(b).railH) : b.deckH - 3.5;
    const between = b.style === 'frame' && onBed;
    const span = between ? W - 2 * LEG : W + 2 * over, height = b.headH - y0;
    if (b.headboard === 'panel') framePanel('Headboard', span, height, 4, between ? 0 : 3, ht, between, between ? RAIL_H : 6);
    else if (b.headboard === 'slab') {
      const nb = Math.max(1, Math.ceil(height / 5));
      pieces.push({ name: 'Headboard slab', assembly: 'Headboard', l: span + (between ? 2 * tenonL : 0), w: height, t: ht, material: `${show} (solid), glued up from ${nb} boards`, stock: 'solid', grain: 'along the length (across the bed)', machining: [between ? 'stub tenons into the posts, glued at the middle only' : 'slotted screw holes for the battens'], join: 'Headboard' });
      pieces.push({ name: 'Headboard batten', assembly: 'Headboard', qty: 2, l: Math.max(6, height - 4), w: 3, t: 0.75, material: secondary, stock: 'solid', grain: 'along the length', machining: ['slotted screw holes across the slab’s grain'], join: 'Headboard' });
    } else {
      pieces.push({ name: 'Headboard back (for upholstery)', assembly: 'Headboard', l: span, w: height, t: PLY, material: sheet, stock: 'sheet', grain: 'n/a', machining: ['mounting holes to suit'], join: 'Headboard' });
      notDetailed.push('Upholstered headboard: the foam, fabric and how it’s fixed are the upholsterer’s, not detailed here');
    }
    if (b.headMount === 'wall') for (const side of ['on the wall', 'on the headboard']) pieces.push({ name: `French cleat, ${side}`, assembly: 'Headboard', l: span - 4, w: 3.5, t: 0.75, material: secondary, stock: 'solid', grain: 'along the length', machining: ['45° bevel along one edge', side === 'on the wall' ? 'screwed into the studs' : 'glued and screwed to the back'], join: 'Headboard' });
  }
  return { components: collect('B', pieces), assemblies: [...assemblies.values()], notDetailed, checks, ...(bedSlides ? { slides: bedSlides } : {}) };

  /** A frame-and-panel board: top and bottom rails (tenoned into posts, or into its own stiles), muntins, and floating panels about 22" wide. */
  function framePanel(label: 'Headboard' | 'Footboard', span: number, height: number, topW: number, stileW: number, t: number, intoPosts: boolean, bottomW = 0) {
    const inside = span - 2 * stileW;
    const n = Math.max(1, Math.round(inside / 22)), mw = 2;
    const railL = inside + 2 * (intoPosts ? tenonL : TENON);
    const pw = (inside - (n - 1) * mw) / n + 2 * GROOVE, ph = height - topW - bottomW + 2 * GROOVE;
    const gapW = solid ? 2 * panelGap(pw, sp).eachSide : 1 / 16;
    const groove = '1/4" × 1/2" groove for the panels';
    if (stileW) pieces.push({ name: `${label} stile`, assembly: label, qty: 2, l: height, w: stileW, t, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: ['mortises for the rails', groove], join: label });
    pieces.push({ name: `${label} top rail`, assembly: label, l: railL, w: topW, t, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: [...tenon(t), groove, ...(n > 1 ? [`${n - 1} mortise${n > 2 ? 's' : ''} for the muntins`] : [])], join: label });
    if (bottomW) pieces.push({ name: `${label} bottom rail`, assembly: label, l: railL, w: bottomW, t, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: [...tenon(t), groove, ...(n > 1 ? [`${n - 1} mortise${n > 2 ? 's' : ''} for the muntins`] : []), ...(label === 'Headboard' && intoPosts ? ['doubles as the head end rail'] : [])], join: label });
    if (n > 1) pieces.push({ name: `${label} muntin`, assembly: label, qty: n - 1, l: height - topW - bottomW + 2 * TENON, w: mw, t, material: `${show} (solid)`, stock: 'solid', grain: 'along the length', machining: ['tenons both ends', 'grooves both edges'], join: label });
    pieces.push({ name: `${label} panel`, assembly: label, qty: n, l: ph - 1 / 16, w: pw - gapW, t: solid ? 0.5 : 0.25, material: solid ? `${sp} (solid), 1/2" rabbeted to a 1/4" tongue` : b.grade === 'stain' ? `1/4" ${sp.toLowerCase()} veneer plywood` : '1/4" plywood', stock: solid ? 'solid' : 'sheet', grain: 'vertical', machining: solid ? [`floats: ${fi(gapW / 2)} each side, pinned at the middle of the top and bottom only`] : ['glued in'], join: `${label} panel` });
  }
}
