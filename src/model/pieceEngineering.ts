// How beds and freestanding case pieces (nightstands, dressers, chests, sideboards and buffets, media
// consoles) go together, in the same terms as the tables' engineering (joinery.ts): each joint with
// its sizes and fit, each component's finished and rough size with board feet and grain, the hardware
// schedule, wood movement, checks, the assembly and disassembly, and the labor beside the shop's
// standards. Worked out from the same parts the 3D view, drawings and estimate use.
//
// Freestanding furniture isn't built like the shop's built-in cabinets: solid wood parts are joined so
// they can move with the seasons (floating panels, tops held with fasteners that slide, frames glued
// only at the front), and a case stands on its own base. The checks are geometry and rules of thumb,
// not an engineering rating: nothing here says a piece is strong enough for its use.
import type { Project } from './types';
import { bedEstimate, bedParts, bedSize, mattressOf, type Bed } from './bed';
import { caseEstimate, caseOpenings, caseParts, caseSize, caseSlide, slideLength, type CasePiece } from './casePiece';
import { movementCoef } from './furniture';
import { defaultAllowance, ENGINEERING_NOTE, panelGap, roughThickness, type Allowance, type Component, type Engineering, type Fastener, type Joint } from './joinery';
import { qtyOf, type TablePart } from './tableParts';
import { bedConstruction, caseConstruction, type Construction, type MfgComponent } from './pieceConstruction';
import { quoteOf } from './quote';
import { amPerBF } from './faceframe';
import { eaglePrice } from './eagle';
import { fmt } from '../units';

const fi = (v: number) => fmt(Math.round(v * 16) / 16);
const r16 = (v: number) => Math.round(v * 16) / 16;

/** How a bed's side rails meet the posts: knock-down either way, so it comes apart to move. */
export type BedRailJoint = 'bolts' | 'hooks' | 'brackets';
export const bedRailJointLabel: Record<BedRailJoint, string> = { bolts: 'Bed bolts with barrel nuts (traditional, hidden behind caps)', hooks: 'Mortised bed-rail hooks (fittings set flush)', brackets: 'Surface-mounted bed-rail brackets' };
/** How a case's sides, top, bottom and back are joined. */
export type CaseJoinery = 'dado-rabbet' | 'dovetail' | 'loose-tenon' | 'dowel' | 'pocket-screw';
export const caseJoineryLabel: Record<CaseJoinery, string> = { 'dado-rabbet': 'Dados and rabbets', dovetail: 'Dovetails at the top and bottom', 'loose-tenon': 'Loose tenons (Domino style)', dowel: 'Dowels', 'pocket-screw': 'Pocket screws (paint grade, hidden faces only)' };
/** How the drawer boxes are joined. */
export type DrawerJoinery = 'dovetail' | 'rabbet-pinned' | 'dowel';
export const drawerJoineryLabel: Record<DrawerJoinery, string> = { dovetail: 'Dovetailed (half-blind at the front, through at the back)', 'rabbet-pinned': 'Rabbeted and pinned', dowel: 'Doweled' };

/** A manufacturing component in the engineering: the construction's, with its rough size and board feet. */
export interface PieceComponent extends Component { mark: string; assembly: string; material: string; stock: MfgComponent['stock']; hand?: 'left' | 'right'; machining: string[] }

/**
 * What the piece costs the shop to make, from its own components (the takeoff), its hardware and the
 * engineering's hours at the internal labor cost. Internal only: the selling price comes from the shop's
 * standards (caseEstimate, bedEstimate), and this never changes it.
 */
export interface ManufacturingCost { lines: { label: string; cost: number; detail: string; missing?: string }[]; total: number; note: string; /** Every required material and hardware item priced (CS-613); else total is the known subtotal. */ complete: boolean; unpriced: string[] }

export interface PieceEngineering extends Engineering {
  components: PieceComponent[];
  /** The manufacturing components, assemblies and what isn't detailed (pieceConstruction.ts). */
  construction: Construction;
  /** Manufacturing-ready only when nothing is left undetailed. */
  ready: boolean;
  cost: ManufacturingCost;
  /** How it goes together, in order. */
  assembly: string[];
  /** How it comes apart to move (beds), or that it doesn't. */
  disassembly: string[];
  /** Every place solid wood moves, and what allows it. */
  movementNotes: string[];
}

/** Each component, finished and rough, from the piece's parts (sheet goods counted apart from solid wood). */
function componentsOf(parts: TablePart[], allowance: Allowance, sheet: (p: TablePart) => boolean, grain: (p: TablePart) => string, jointsOf: Map<string, string[]>): Component[] {
  return parts.filter((p) => p.role !== 'cushion' && p.role !== 'metal' && p.role !== 'post' && (p.qty ?? 1) > 0).map((p) => {
    const thin = Math.min(p.width, p.thick), wide = Math.max(p.width, p.thick);
    if (sheet(p)) return { name: p.name, role: p.role, qty: p.qty, finished: { l: p.length, w: wide, t: thin }, rough: { l: p.length, w: wide, t: thin, nominal: `${fi(thin)} sheet`, laminations: 1 }, bfEach: 0, grain: grain(p), joints: jointsOf.get(p.name) ?? [], note: `${p.note ? `${p.note}; ` : ''}cut from sheet goods (no board feet)` };
    const rt = roughThickness(thin);
    const rough = { l: p.length + allowance.length, w: wide + allowance.width, t: rt.t, nominal: rt.nominal, laminations: rt.laminations };
    return { name: p.name, role: p.role, qty: p.qty, finished: { l: p.length, w: wide, t: thin }, rough, bfEach: Math.round((rough.l * rough.w * rough.t) / 144 * 100) / 100, grain: grain(p), joints: jointsOf.get(p.name) ?? [], ...(p.note ? { note: p.note } : {}) };
  });
}

function jointBook() {
  const joints: Joint[] = [];
  const jointsOf = new Map<string, string[]>();
  const add = (j: Omit<Joint, 'id'>) => { const id = `J${joints.length + 1}`; joints.push({ ...j, id }); for (const n of [j.from, j.into]) jointsOf.set(n, [...(jointsOf.get(n) ?? []), id]); };
  return { joints, jointsOf, add };
}
const bfTotals = (components: Component[], allowance: Allowance) => {
  const finished = components.reduce((s, c) => s + (c.bfEach ? (c.finished.l * c.finished.w * c.finished.t) / 144 * c.qty : 0), 0);
  const rough = components.reduce((s, c) => s + c.bfEach * c.qty, 0);
  return { finished: Math.round(finished * 10) / 10, rough: Math.round(rough * 10) / 10, withWaste: Math.round(rough * (1 + allowance.waste) * 10) / 10 };
};
const hoursOf = (minutes: { minutes: number }[]) => Math.round(minutes.reduce((s, m) => s + m.minutes, 0) / 6) / 10;

/** The construction's components with rough sizes and board feet (solid stock only), each keeping its mark, hand and machining. */
function mfgComponents(k: Construction, allowance: Allowance, jointsOf: Map<string, string[]>): PieceComponent[] {
  return k.components.map((m) => {
    const joints = [...new Set([...(jointsOf.get(m.join) ?? []), ...(jointsOf.get(m.name) ?? [])])];
    const base = { mark: m.mark, name: m.name, assembly: m.assembly, role: 'apron' as const, qty: m.qty, material: m.material, stock: m.stock, ...(m.hand ? { hand: m.hand } : {}), machining: m.machining, grain: m.grain, joints, ...(m.note ? { note: m.note } : {}), finished: { l: m.l, w: m.w, t: m.t } };
    if (m.stock !== 'solid') return { ...base, rough: { l: m.l, w: m.w, t: m.t, nominal: m.stock === 'sheet' ? `${fi(m.t)} sheet` : 'purchased', laminations: 1 }, bfEach: 0 };
    const rt = roughThickness(Math.min(m.w, m.t));
    const rough = { l: m.l + allowance.length, w: Math.max(m.w, m.t) + allowance.width, t: rt.t, nominal: rt.nominal, laminations: rt.laminations };
    return { ...base, rough, bfEach: Math.round((rough.l * rough.w * rough.t) / 144 * 100) / 100 };
  });
}

/** The species a solid component is cut from (its material starts with it). */
const speciesOf = (material: string) => material.replace(/ \(.*$/, '').replace(/,.*$/, '').trim();
/** A sheet component's sheet, as the price book names it. */
const sheetOf = (material: string) => material.replace(/, front edge banded.*$/, '').trim();
const PRICED: Record<string, number> = { 'Drawer slides (pairs)': 38, Hinges: 7, Knobs: 8, Pulls: 8 };

/** The internal manufacturing cost: lumber by species at rough board feet with waste, sheets by area, bought parts, priced hardware, and the engineering hours at the labor cost. */
function manufacturingCost(components: PieceComponent[], fasteners: Fastener[], hours: number, allowance: Allowance, piece: { species: string; pricePerBF: number }, p?: Project, finish?: { cost: number; detail: string }): ManufacturingCost {
  const lines: ManufacturingCost['lines'] = [];
  const bySpecies = new Map<string, number>();
  for (const c of components) if (c.stock === 'solid') bySpecies.set(speciesOf(c.material), (bySpecies.get(speciesOf(c.material)) ?? 0) + c.bfEach * c.qty);
  for (const [sp, bf] of bySpecies) {
    const buy = Math.round(bf * (1 + allowance.waste) * 10) / 10;
    const per = (sp === piece.species && piece.pricePerBF) || amPerBF(sp)?.perBF || 0;
    lines.push({ label: `${sp} lumber`, cost: buy * per, detail: `${buy} BF (rough, with ${Math.round(allowance.waste * 100)}% waste)${per ? ` at $${per.toFixed(2)}/BF` : ''}`, ...(per ? {} : { missing: `No $/BF for ${sp.toLowerCase()}` }) });
  }
  const bySheet = new Map<string, number>();
  for (const c of components) if (c.stock === 'sheet') bySheet.set(sheetOf(c.material), (bySheet.get(sheetOf(c.material)) ?? 0) + c.qty * c.finished.l * c.finished.w);
  for (const [mat, area] of bySheet) {
    const sheets = Math.max(1, Math.ceil((area * 1.15) / (48 * 96)));
    const price = p?.sheetPrices?.[mat] ?? p?.cutlist?.stock.find((x) => x.material === mat)?.price ?? 0;
    lines.push({ label: mat, cost: sheets * price, detail: `${sheets} sheet${sheets > 1 ? 's' : ''} (${(area / 144).toFixed(1)} sq ft of parts plus 15%; an area bound, not a nested layout)`, ...(price ? {} : { missing: `No price for ${mat}` }) });
  }
  const bought = components.filter((c) => c.stock === 'purchased' && /Eagle/.test(c.material));
  if (bought.length) lines.push({ label: 'Drawer boxes (Eagle dovetail, purchased)', cost: bought.reduce((t, c) => t + c.qty * eaglePrice('drawerBox', Math.max(6, c.finished.l), Math.max(3, c.finished.w), c.finished.t), 0), detail: bought.map((c) => `${c.qty} × ${fi(c.finished.l)} × ${fi(c.finished.w)} × ${c.finished.t}`).join('; ') });
  const priced = fasteners.filter((f) => PRICED[f.name] != null);
  if (priced.length) lines.push({ label: 'Hardware (priced)', cost: priced.reduce((t, f) => t + f.qty * PRICED[f.name], 0), detail: priced.map((f) => `${f.qty} ${f.name.toLowerCase()} at $${PRICED[f.name]}`).join(', ') });
  const unpriced = fasteners.filter((f) => PRICED[f.name] == null);
  if (unpriced.length) lines.push({ label: 'Other hardware and fasteners', cost: 0, detail: unpriced.map((f) => `${f.qty} ${f.name.toLowerCase()}`).join(', '), missing: 'Not priced: enter them in the shop’s costs to include them' });
  if (finish) lines.push({ label: 'Finish materials (as the standards)', cost: finish.cost, detail: finish.detail });
  const rate = p ? quoteOf(p).laborCost || 65 : 0;
  lines.push({ label: 'Labor (engineering hours)', cost: hours * rate, detail: `${hours.toFixed(1)} h${rate ? ` at $${rate}/h (the shop’s labor cost)` : ''}` });
  const unpricedLines = lines.filter((l) => l.missing).map((l) => l.label);
  return { lines, total: lines.reduce((t, l) => t + l.cost, 0), complete: !unpricedLines.length, unpriced: unpricedLines, note: `Internal manufacturing cost from the engineering takeoff: not the selling price, which comes from the shop’s standards and isn’t changed by this.${unpricedLines.length ? ` Incomplete: ${unpricedLines.join('; ')} ${unpricedLines.length > 1 ? 'have' : 'has'} no price, so the total is the known subtotal.` : ''}` };
}

/* ---------- Beds ---------- */

export function engineerBed(b: Bed, p?: Project, allowance: Allowance = defaultAllowance): PieceEngineering {
  const parts = bedParts(b).filter((x) => x.role !== 'cushion');
  const { joints, jointsOf, add } = jointBook();
  const fasteners: Fastener[] = [];
  const checks: string[] = [];
  const movementNotes: string[] = [];
  const rail: BedRailJoint = b.railJoint ?? 'hooks';
  const solid = b.grade === 'solid';
  const sheetGoods = (x: TablePart) => !solid && (x.role === 'top' || /panel|deck/i.test(x.name)) && x.thick <= 0.8;
  // The long rails, and what they meet: posts (a frame bed), or the end rails at the corners (on feet, or a platform)
  const sideRail = parts.find((x) => /^(Side rail|Base side)$/.test(x.name));
  const endRail = parts.find((x) => /^(End rail|Base end)$/.test(x.name));
  const posts = parts.filter((x) => x.role === 'leg' && /post/i.test(x.name));
  const meet = posts.length ? posts[0].name : endRail?.name ?? 'End rail';
  const at = posts.length ? 'the posts' : 'the corners';
  if (sideRail) {
    if (rail === 'bolts') { add({ kind: 'bolt', label: `Side rails to ${at} (knock-down)`, from: sideRail.name, into: meet, count: 4, detail: `Rail tenoned 1/2" in for alignment; a 3/8" × 6" bed bolt into a barrel nut in the rail; 1-1/4" counterbore covered with a cap`, clearance: 0.01, minutesEach: 35 }); fasteners.push({ name: 'Bed bolts with barrel nuts', qty: 4, spec: '3/8" × 6"', for: 'Side rails' }, { name: 'Bed bolt cover caps', qty: 4, spec: '1-1/4" brass or wood', for: 'Corners' }); }
    else if (rail === 'hooks') { add({ kind: 'screws', label: `Side rails to ${at} (knock-down)`, from: sideRail.name, into: meet, count: 4, detail: 'Mortised bed-rail fasteners: hook plate let into the rail end, slotted plate into the post or end rail, both flush; the rail drops in and draws tight', clearance: 0.01, minutesEach: 25 }); fasteners.push({ name: 'Mortised bed-rail fastener sets', qty: 4, spec: '6" hook and slot plates, with #12 screws', for: 'Side rails' }); }
    else { add({ kind: 'screws', label: `Side rails to ${at} (knock-down)`, from: sideRail.name, into: meet, count: 4, detail: 'Surface-mounted bed-rail brackets screwed to the inside faces', clearance: 0.01, minutesEach: 10 }); fasteners.push({ name: 'Surface bed-rail brackets', qty: 4, spec: 'heavy-duty, with #12 screws', for: 'Side rails' }); }
  }
  if (endRail && posts.length) add({ kind: b.grade === 'paint' ? 'dowel' : 'mortise-tenon', label: 'End rails into the posts (glued: the headboard and footboard are one piece each)', from: endRail.name, into: posts[0].name, count: 2 * (endRail.qty ?? 1), detail: b.grade === 'paint' ? '3 dowels 3/8" × 2" per end' : `Tenon ${fi(r16((endRail.thick ?? 1) / 3))} thick × ${fi(Math.max(0.75, endRail.width - 1))} wide × 1-1/4" long`, clearance: 0.005, minutesEach: b.grade === 'paint' ? 6 : 20 });
  const feet = parts.find((x) => x.role === 'leg' && /^Foot$/.test(x.name));
  if (feet) add({ kind: 'bolt', label: 'Feet to the rails', from: feet.name, into: sideRail?.name ?? 'Rails', count: feet.qty ?? 4, detail: 'Each foot fastened up into the rail corner with a 3/8" hanger bolt and a corner bracket (removable)', clearance: 0.01, minutesEach: 12 });
  const deck = parts.find((x) => x.role === 'top' && /Deck/.test(x.name));
  if (deck) add({ kind: 'screws', label: 'Deck on the cleats', from: deck.name, into: parts.find((x) => /cleat|spine/i.test(x.name))?.name ?? sideRail?.name ?? 'Rails', count: deck.qty ?? 1, detail: 'Deck panels laid on the cleats and screwed every 12" (lift out to move the bed); vent holes so the mattress breathes', clearance: 0.06, minutesEach: 15 });
  const postName = posts[0]?.name ?? meet;
  const panels = parts.filter((x) => x.role === 'breadboard' && /panel/i.test(x.name));
  for (const pn of panels) {
    const g = panelGap(pn.length, b.species);
    if (solid || b.grade === 'stain') {
      add({ kind: 'screws', label: `${pn.name}: floating in grooves`, from: pn.name, into: postName, count: 1, detail: `${solid ? 'Solid panel, raised or flat,' : 'Veneer plywood panel'} in a 1/4" × 1/2" groove; ${solid ? `${fi(g.eachSide)} gap each side for movement; pinned at the middle of the top and bottom only` : 'glued in (plywood doesn’t move)'}`, clearance: solid ? g.eachSide : 0.03, minutesEach: 40 });
      if (solid) movementNotes.push(`${pn.name}: about ${fi(g.movement)} across ${fi(pn.length)} through the year; floats in its grooves with ${fi(g.eachSide)} each side, never glued.`);
    }
  }
  if (b.headboard === 'slab' && solid) movementNotes.push('A solid slab headboard is fastened to the posts through slotted holes (or with a sliding dovetail), glued at the middle only: it can’t be glued across the posts’ grain.');
  if (b.headboard === 'upholstered') fasteners.push({ name: 'French cleat or hanger bolts for the upholstered panel', qty: 1, spec: 'to suit', for: 'Headboard' });
  const slats = parts.find((x) => x.role === 'slat');
  const cleat = parts.find((x) => /cleat/i.test(x.name));
  if (slats) {
    add({ kind: 'screws', label: 'Slats on the cleats', from: slats.name, into: cleat?.name ?? 'Side rails', count: slats.qty * 2, detail: `${slats.qty} slats, ${fi(slats.width)} wide at about ${fi(Math.max(0, ((mattressOf(b).l - slats.qty * slats.width) / Math.max(1, slats.qty - 1))))} apart, each screwed at one end only (or in spacer strips) so they can be lifted out`, clearance: 0.06, minutesEach: 2 });
    fasteners.push({ name: 'Screws for the slats', qty: slats.qty, spec: '#8 × 1-1/4"', for: 'Slats' });
    const gap = (mattressOf(b).l - slats.qty * slats.width) / Math.max(1, slats.qty - 1);
    if (gap > 3) checks.push(`Slats about ${fi(gap)} apart: most mattress makers want 3" or less (check the mattress’s warranty).`);
  }
  // Slats need ledgers on the side rails; where the parts have none, they're called for here (not drawn)
  if (slats && !cleat && sideRail) { add({ kind: 'screws', label: 'Slat ledgers glued and screwed to the side rails', from: 'Slat ledger', into: sideRail.name, count: Math.ceil(sideRail.length / 8) * 2, detail: '1" × 1-1/2" ledger strips along the inside of each side rail, glued and screwed every 8", the slats resting on them', clearance: 0, minutesEach: 2 }); fasteners.push({ name: 'Screws for the slat ledgers', qty: Math.ceil(sideRail.length / 8) * 2, spec: '#10 × 2"', for: 'Slat ledgers' }); }
  if (cleat && sideRail) { add({ kind: 'screws', label: 'Deck cleats to the side rails', from: cleat.name, into: sideRail.name, count: Math.ceil(sideRail.length / 8) * 2, detail: 'Glued and screwed every 8" (the cleat runs with the rail’s grain)', clearance: 0, minutesEach: 2 }); fasteners.push({ name: 'Screws for the cleats', qty: Math.ceil(sideRail.length / 8) * 2, spec: '#10 × 2-1/2"', for: 'Deck cleats' }); }
  const center = parts.find((x) => /Center (support|rail|spine)/i.test(x.name));
  if (center) { add({ kind: 'screws', label: 'Center support to the end rails', from: center.name, into: endRail?.name ?? 'End rails', count: 2, detail: 'Hung on steel center-rail brackets (lifts out), with a foot or two to the floor', clearance: 0.03, minutesEach: 12 }); fasteners.push({ name: 'Center-rail hanger brackets', qty: 2, spec: 'steel', for: 'Center support' }); }
  else if (mattressOf(b).w >= 53) checks.push('A bed this wide wants a center support down its length with a foot to the floor.');
  // Every drawer the base is built with (drawers is per side), the same count the estimate prices
  const bedDrawers = qtyOf(parts, 'Drawer front');
  if (bedDrawers) { fasteners.push({ name: 'Drawer slides (pairs)', qty: bedDrawers, spec: 'full-extension, side-mount, 100 lb', for: 'Under-bed drawers' }); add({ kind: 'dowel', label: 'Drawer boxes', from: 'Drawer front', into: 'Drawer box', count: bedDrawers * 4, detail: 'Box corners dovetailed or rabbeted and pinned; 1/2" plywood bottom in a groove', clearance: 0.03, minutesEach: 25 }); }
  fasteners.push({ name: 'Felt or nylon glides', qty: parts.filter((x) => x.role === 'leg').reduce((s, x) => s + (x.qty ?? 1), 0), spec: 'nail-in', for: 'Feet and posts' });
  // Mattress fit
  const { innerW, innerL } = bedSize(b);
  const m = mattressOf(b);
  if (innerW - m.w < 0.5 || innerL - m.l < 0.5) checks.push(`The opening is ${fi(innerW)} × ${fi(innerL)} for a ${fi(m.w)} × ${fi(m.l)} mattress: leave at least 1/4" each way for bedding.`);
  if (innerW - m.w > 2 || innerL - m.l > 2) checks.push(`The opening leaves ${fi(Math.max(innerW - m.w, innerL - m.l))} around the mattress: it will slide; add a stop or close the gap.`);
  if (sideRail && sideRail.width < 5 && (sideRail.length ?? 0) > 70) checks.push(`Side rails ${fi(sideRail.width)} deep over ${fi(sideRail.length)}: they may bow; 5"–6" is usual (rule of thumb).`);
  // The components are the construction's (pieceConstruction.ts): the slat ledgers, center support and its legs, every rail and panel
  const construction = bedConstruction(b, p?.settings);
  checks.push(...construction.checks);
  if (construction.slides) { const f = fasteners.find((x) => x.name === 'Drawer slides (pairs)'); if (f) f.spec = `${construction.slides.name}, ${construction.slides.length}", full extension`; }
  void sheetGoods; void componentsOf;
  const centerLegs = construction.components.filter((x) => /Center support (leg|foot)/.test(x.name)).reduce((t, x) => t + x.qty, 0);
  if (centerLegs) fasteners.push({ name: 'Hanger bolts for the center support', qty: centerLegs, spec: '5/16" × 3"', for: 'Center support' }, { name: 'Glides for the center support', qty: centerLegs, spec: 'nail-in', for: 'Center support' });
  const components = mfgComponents(construction, allowance, jointsOf);
  const minutes = [...joints.map((j) => ({ label: `${j.label} (${j.count} × ${j.minutesEach} min)`, minutes: j.count * j.minutesEach })), { label: 'Milling the solid parts from rough', minutes: Math.round(10 * components.filter((c) => c.bfEach > 0).reduce((s, c) => s + c.qty, 0)) }, { label: 'Dry assembly, knock-down fit and labeling the parts', minutes: 60 }];
  const standardsHours = p ? Math.round(bedEstimate(b, p).hours.reduce((s, h) => s + h.hours, 0) * 10) / 10 : 0;
  const finish = p ? bedEstimate(b, p).materials.find((m) => /^Finish/.test(m.label)) : undefined;
  const cost = manufacturingCost(components, fasteners, hoursOf(minutes), allowance, b, p, finish);
  return {
    construction, ready: !construction.notDetailed.length, cost,
    joints, components, fasteners, checks, minutes, hours: hoursOf(minutes), standardsHours,
    movement: { top: 0, slot: 0, note: movementNotes[0] ?? (solid ? 'Solid parts run with their grain along their length; panels float.' : 'Panels are plywood: they don’t move with the seasons.') },
    bf: bfTotals(components, allowance), note: ENGINEERING_NOTE, movementNotes,
    assembly: [
      'Mill the solid parts from rough; cut the posts, rails and panels to the finished sizes below.',
      'Cut the end-rail joints and panel grooves; dry fit the headboard and footboard.',
      'Glue up the headboard and footboard (posts, end rails, panels floating, not glued).',
      `Fit the rail fasteners (${bedRailJointLabel[rail].toLowerCase()}) with the bed dry-assembled square; number each rail end to its post.`,
      'Glue and screw the deck cleats to the side rails; fit the center support and slats.',
      'Finish the parts apart; assemble in the room.',
    ],
    disassembly: [`Comes apart into ${b.headboard !== 'none' ? 'the headboard, ' : ''}${b.footboard ? 'the footboard, ' : ''}two side rails${center ? ', the center support' : ''}${slats ? ' and the slats' : ''}: ${rail === 'bolts' ? 'unbolt' : 'lift'} the rails at the posts. Nothing is glued across the knock-down joints.`],
  };
}

/* ---------- Case pieces ---------- */

export function engineerCase(c: CasePiece, p?: Project, allowance: Allowance = defaultAllowance): PieceEngineering {
  const parts = caseParts(c);
  const { joints, jointsOf, add } = jointBook();
  const fasteners: Fastener[] = [];
  const checks: string[] = [];
  const movementNotes: string[] = [];
  const solid = c.grade === 'solid';
  const how: CaseJoinery = c.caseJoinery ?? (solid ? 'dovetail' : 'dado-rabbet');
  const drawerHow: DrawerJoinery = c.drawerJoinery ?? 'dovetail';
  const { cw, cd } = caseSize(c);
  const sheetGoods = (x: TablePart) => (!solid && (x.name === 'Case side' || x.name === 'Case bottom and sub-top' || x.name === 'Adjustable shelf')) || x.name === 'Back' && !solid;
  // The case
  const side = parts.find((x) => x.name === 'Case side');
  const bottom = parts.find((x) => /bottom/i.test(x.name));
  if (side && bottom) {
    if (how === 'pocket-screw' && c.grade !== 'paint') checks.push('Pocket screws leave holes: on a stain-grade or solid case, keep them to faces nobody sees, or choose another joint.');
    const detail = how === 'dado-rabbet' ? `Bottom and sub-top in 1/4" deep dados in the sides; ${solid ? 'solid sides glued only along the front 3"' : 'glued and pinned'}` : how === 'dovetail' ? 'Through or half-blind dovetails, sub-top to sides; bottom in a stopped sliding dovetail' : how === 'loose-tenon' ? '10 × 50 mm loose tenons every 6"' : how === 'dowel' ? '3/8" × 2" dowels every 4"' : 'Pocket screws from the hidden faces, every 6"';
    const n = how === 'loose-tenon' ? Math.ceil(cd / 6) : how === 'dowel' ? Math.ceil(cd / 4) : how === 'pocket-screw' ? Math.ceil(cd / 6) : 1;
    add({ kind: how === 'dowel' ? 'dowel' : how === 'loose-tenon' ? 'loose-tenon' : 'screws', label: `Case: sides to top and bottom (${caseJoineryLabel[how].toLowerCase()})`, from: bottom.name, into: side.name, count: 4 * n, detail, clearance: 0.005, minutesEach: how === 'dovetail' ? 30 : how === 'dado-rabbet' ? 10 : how === 'loose-tenon' ? 4 : how === 'dowel' ? 3 : 2 });
    if (how === 'dowel') fasteners.push({ name: 'Fluted dowels', qty: 4 * n, spec: '3/8" × 2"', for: 'Case' });
    if (how === 'loose-tenon') fasteners.push({ name: 'Loose tenons', qty: 4 * n, spec: '10 × 50 mm', for: 'Case' });
    if (how === 'pocket-screw') fasteners.push({ name: 'Pocket screws', qty: 4 * n, spec: '1-1/4" coarse thread', for: 'Case' });
  }
  const back = parts.find((x) => x.name === 'Back');
  if (back) {
    if (solid) { add({ kind: 'screws', label: 'Back: shiplapped boards', from: back.name, into: side?.name ?? 'Case side', count: Math.ceil(cw / 5), detail: 'Shiplapped boards in a 1/2" × 3/8" rabbet, each screwed once at the top and bottom, a nickel’s gap between them', clearance: 0.06, minutesEach: 6 }); movementNotes.push('The back: shiplapped boards with a small gap at each lap, screwed once at the top and bottom, so they can move.'); }
    else add({ kind: 'screws', label: 'Back panel in a rabbet', from: back.name, into: side?.name ?? 'Case side', count: 1, detail: '1/4" plywood back in a 3/8" × 1/4" rabbet, glued and pinned (squares the case)', clearance: 0, minutesEach: 20 });
  }
  // Web frames (dust frames) between drawers, for solid cases: glued at the front only
  const drawerOps = caseOpenings(c).filter((o) => o.type === 'drawer');
  const doorOps = caseOpenings(c).filter((o) => o.type === 'doors');
  const rows = new Set(drawerOps.map((o) => o.row)).size;
  if (solid && rows > 1) {
    add({ kind: 'mortise-tenon', label: 'Web frames between the drawers', from: 'Web frame', into: side?.name ?? 'Case side', count: (rows - 1) * 2, detail: 'Frames of 3/4" × 2-1/2" rails, mortise-and-tenoned, in 1/4" dados; glued to the sides along the front 3" only, back rails on unglued tenons so the sides can move; optional 1/4" dust panel', clearance: 0.03, minutesEach: 35 });
    movementNotes.push(`The case sides (${fi(cd)} deep) move about ${fi(r16(cd * movementCoef(c.species) * 4))} across their depth; the web frames are glued only at the front, so they don’t restrain them.`);
  }
  // Face frame (where there is one)
  const stile = parts.find((x) => /Face frame stile/.test(x.name));
  if (stile) add({ kind: c.grade === 'paint' ? 'screws' : 'mortise-tenon', label: 'Face frame', from: 'Face frame top and bottom rail', into: stile.name, count: 4, detail: c.grade === 'paint' ? 'Pocket screws from the back' : 'Mortise and tenon, 1/4" × 1" tenons', clearance: 0.005, minutesEach: c.grade === 'paint' ? 4 : 18 });
  // The top: held so it can move
  const top = parts.find((x) => x.role === 'top');
  if (top) {
    const mv = c.depth * movementCoef(c.species) * 4;
    if (solid || c.grade === 'stain') {
      const n = Math.max(4, Math.ceil(c.width / 10));
      fasteners.push({ name: 'Figure-8 fasteners', qty: n, spec: 'steel, with #8 × 5/8" screws', for: 'Top' });
      add({ kind: 'screws', label: 'Top to the case: figure-8 fasteners', from: top.name, into: side?.name ?? 'Case', count: n, detail: solid ? `Recessed in the sub-top and sides; the top is fixed at the front so the overhang stays even, and moves about ${fi(r16(mv))} toward the back` : 'Recessed in the sub-top', clearance: solid ? r16(mv / 2) : 0, minutesEach: 4 });
      if (solid) movementNotes.push(`The top (${fi(c.depth)} deep, ${c.species}) moves about ${fi(r16(mv))} across its depth: fixed at the front, free toward the back.`);
    }
  }
  // Drawers
  const slide = slideLength(c);
  if (drawerOps.length) {
    for (const o of drawerOps) void o;
    const boxH = (o: (typeof drawerOps)[number]) => Math.max(2, r16(o.y1 - o.y0 - 1.5));
    // Dovetailed boxes are bought (Eagle, as the estimate prices them): only the fronts are fitted here; the others are built by the joinery chosen
    if (drawerHow === 'dovetail') add({ kind: 'screws', label: 'Drawer fronts to the boxes (Eagle dovetail boxes, purchased)', from: 'Drawer front', into: 'Drawer box side', count: drawerOps.length * 4, detail: `${drawerOps.length} bought boxes, ${slide}" deep (sizes in the components); fronts screwed on from inside, adjusted for even gaps`, clearance: 0.03, minutesEach: 4 });
    else add({ kind: drawerHow === 'dowel' ? 'dowel' : 'screws', label: `Drawer boxes (${drawerJoineryLabel[drawerHow].toLowerCase()})`, from: 'Drawer box side', into: 'Drawer front', count: drawerOps.length * 4, detail: `${drawerOps.length} boxes, ${slide}" deep, sides 1/2" ${solid || c.grade === 'stain' ? 'solid maple' : 'Baltic birch'}; heights ${[...new Set(drawerOps.map(boxH))].map(fi).join(', ')}; 1/4" plywood bottoms in a groove`, clearance: 0.03, minutesEach: 8 });
    fasteners.push({ name: 'Drawer slides (pairs)', qty: drawerOps.length, spec: `${slide}" full-extension soft-close${c.fronts === 'inset' ? ', undermount' : ''}`, for: 'Drawers' });
  }
  // Doors: the leaves the piece is built with (an opening over 24" is a pair), at their own widths
  const doorParts = parts.filter((x) => x.name === 'Door');
  const doors = qtyOf(parts, 'Door');
  if (doors) {
    if (c.frontStyle === 'shaker') {
      const pw = Math.max(...doorParts.map((x) => x.width)) - 4.5;
      const g = panelGap(pw, c.species);
      add({ kind: 'mortise-tenon', label: 'Doors: frame and panel', from: 'Door', into: 'Door', count: doors * 4, detail: `Stiles and rails 2-1/4" wide, cope-and-stick or 1/4" × 1" tenons; ${solid ? `solid panel floating in its grooves, ${fi(g.eachSide)} each side, space balls or a pin at the middle only` : 'plywood panel, glued in'}`, clearance: solid ? g.eachSide : 0.005, minutesEach: 15 });
      if (solid) movementNotes.push(`Door panels (about ${fi(pw)} wide) move about ${fi(g.movement)}: they float, unglued.`);
    } else if (solid) {
      const w = Math.max(...doorParts.map((x) => x.width));
      if (w > 12) checks.push(`Solid slab doors ${fi(w)} wide can cup: add battens (screwed through slots), or make them frame and panel.`);
    }
    fasteners.push({ name: 'Hinges', qty: doors * 2, spec: c.fronts === 'inset' ? 'butt hinges, mortised (or inset cup hinges)' : 'concealed cup hinges, soft-close', for: 'Doors' }, { name: c.fronts === 'inset' ? 'Door catches' : 'Door bumpers', qty: doors, spec: c.fronts === 'inset' ? 'magnetic or ball catches' : 'clear', for: 'Doors' });
  }
  // Knobs or pulls: exactly the ones placed on the fronts (casePiece.ts, two on a drawer front over 24")
  const pulls = parts.filter((x) => x.role === 'post' && (x.name === 'Knob' || x.name === 'Pull')).reduce((t, x) => t + x.qty, 0);
  if (c.hardware !== 'none' && pulls) fasteners.push({ name: c.hardware === 'knobs' ? 'Knobs' : 'Pulls', qty: pulls, spec: 'to be selected', for: 'Fronts' });
  const shelves = qtyOf(parts, 'Adjustable shelf');
  if (shelves) fasteners.push({ name: 'Shelf pins', qty: 4 * shelves, spec: '5 mm, brass', for: 'Adjustable shelves' });
  // The base
  const legs = parts.filter((x) => x.role === 'leg');
  // Legs as drawn: hanger bolts into threaded inserts in corner blocks under the case bottom (not an apron frame)
  if (legs.length && c.base === 'legs') { add({ kind: 'bolt', label: 'Legs to the case', from: 'Leg', into: 'Case bottom and sub-top', count: legs.reduce((s, l) => s + (l.qty ?? 1), 0), detail: 'Each leg on a 5/16" hanger bolt into a threaded insert in a corner block glued and screwed under the case bottom (removable)', clearance: 0.01, minutesEach: 12 }); fasteners.push({ name: 'Hanger bolts', qty: 4, spec: '5/16" × 2-1/2"', for: 'Legs' }, { name: 'Threaded inserts', qty: 4, spec: '5/16-18', for: 'Leg corner blocks' }); }
  if (c.base === 'plinth') { add({ kind: 'screws', label: 'Plinth to the case', from: 'Plinth', into: 'Case bottom and sub-top', count: 1, detail: 'Mitered front and returns, glued at the miters, a back rail between the returns and a block in each corner; screwed up into the case through slotted holes across the grain', clearance: 0.06, minutesEach: 45 }); fasteners.push({ name: 'Leveling glides', qty: 4, spec: 'threaded', for: 'Plinth' }, { name: 'T-nuts', qty: 4, spec: 'to suit the glides', for: 'Plinth corner blocks' }); }
  else fasteners.push({ name: 'Felt or nylon glides', qty: legs.reduce((s, l) => s + (l.qty ?? 1), 0) || 4, spec: 'nail-in', for: 'Feet' });
  if (c.kind === 'chest' || c.height > 40) fasteners.push({ name: 'Anti-tip furniture strap', qty: 1, spec: 'to the wall', for: 'Tip-over' });
  if (solid && how === 'pocket-screw') checks.push('A solid case held with pocket screws across the grain will split as it moves: use dados, dovetails or loose tenons.');
  if (solid && stile && c.grade === 'solid' && cd > 16) checks.push(`A face frame glued across ${fi(cd)} solid sides restrains them only at the front edge: fine, but glue the frame to the front 2" of the sides only.`);
  // The components are the construction's (pieceConstruction.ts): sized by the case and drawer joinery chosen
  const construction = caseConstruction(c, p?.settings);
  checks.push(...construction.checks);
  // The slides the boxes are sized for (CS-612): their name and length in the schedule
  if (construction.slides) { const f = fasteners.find((x) => x.name === 'Drawer slides (pairs)'); if (f) f.spec = `${construction.slides.name}, ${construction.slides.length}"${caseSlide(c, p?.settings) === 'tandem' ? ', full extension, soft-close' : ', full-extension soft-close'}`; }
  void sheetGoods;
  const components = mfgComponents(construction, allowance, jointsOf);
  const minutes = [...joints.map((j) => ({ label: `${j.label} (${j.count} × ${j.minutesEach} min)`, minutes: j.count * j.minutesEach })), { label: 'Milling the solid parts from rough', minutes: Math.round(10 * components.filter((x) => x.bfEach > 0).reduce((s, x) => s + x.qty, 0)) }, { label: 'Fitting the drawers and doors', minutes: drawerOps.length * 20 + doors * 25 }];
  const standardsHours = p ? Math.round(caseEstimate(c, p).hours.reduce((s, h) => s + h.hours, 0) * 10) / 10 : 0;
  const finish = p ? caseEstimate(c, p).materials.find((m) => /^Finish/.test(m.label)) : undefined;
  const cost = manufacturingCost(components, fasteners, hoursOf(minutes), allowance, c, p, finish);
  return {
    construction, ready: !construction.notDetailed.length, cost,
    joints, components, fasteners, checks, minutes, hours: hoursOf(minutes), standardsHours,
    movement: { top: top ? r16(c.depth * movementCoef(c.species) * 4) : 0, slot: top ? r16(c.depth * movementCoef(c.species) * 2) : 0, note: movementNotes[0] ?? (c.grade === 'paint' ? 'Paint grade: plywood case, solid poplar only in frames and edges; little seasonal movement.' : 'Veneer plywood case; the solid top and frames are fastened so they can move.') },
    bf: bfTotals(components, allowance), note: ENGINEERING_NOTE, movementNotes,
    assembly: [
      'Mill the solid parts from rough; cut the sheet parts.',
      `Cut the case joinery (${caseJoineryLabel[how].toLowerCase()}) and the back ${solid ? 'rabbet for the shiplap' : 'rabbet'}${solid && rows > 1 ? '; the dados for the web frames' : ''}.`,
      'Dry fit the case; glue it up square (diagonals equal); fit the back.',
      ...(stile ? ['Build and fit the face frame; glue it to the front edges.'] : []),
      `Build the base (${c.base === 'plinth' ? 'mitered plinth' : 'legs and frame'}); fasten the case to it through slotted holes.`,
      ...(drawerOps.length ? ['Build the drawer boxes; mount the slides; fit the fronts with even gaps.'] : []),
      ...(doorOps.length ? ['Build the doors; hang them; set the gaps and catches.'] : []),
      'Fasten the top so it can move; finish; fit the hardware.',
    ],
    disassembly: ['A case piece goes as one; take the drawers out and the doors off for moving.'],
  };
}
