// How a table-type piece (tables, benches, desks, consoles, stools) goes together, worked out from its
// parts: each joint (mortise and tenon, loose tenon, dowels, wedged through tenons, breadboard ends,
// bolts), its sizes and fit clearances; each component's finished and rough size, nominal stock and
// board feet with the milling allowances, its grain direction and its joints; how much the top will
// move with the seasons, and how it's held on so it can (buttons, figure-8s, Z-clips, with the slot
// each needs); the hardware; geometry checks; the labor minutes, as an engineering estimate beside the
// shop's standards (used for the price only when the owner chooses); and flat outlines for a CNC.
//
// The checks are geometry and rules of thumb (tenon proportions, wall thickness, leg slenderness,
// clearances). They are not an engineering rating: nothing here says a piece is strong enough.
import { cutSize } from './componentMaterial';
import type { DiningTable } from './furniture';
import { isBench, movementCoef, stretchersOf, tableStandards } from './furniture';
import { APRON_SET, APRON_T, CB_T, centreTenon, cornerBlock, tableParts, type TablePart } from './tableParts';
import { fmt } from '../units';
const fmtIn = (v: number) => fmt(Math.round(v * 16) / 16);
const fmt32 = (v: number) => fmt(Math.round(v * 32) / 32);

export type BaseJoinery = 'mortise-tenon' | 'loose-tenon' | 'dowel' | 'pocket-screw';
export const baseJoineryLabel: Record<BaseJoinery, string> = { 'mortise-tenon': 'Mortise and tenon', 'loose-tenon': 'Loose tenons (Domino style)', dowel: 'Dowels', 'pocket-screw': 'Pocket screws with corner blocks' };
export type TopAttach = 'buttons' | 'figure8' | 'zclips' | 'buttons-figure8';
export const topAttachLabel: Record<TopAttach, string> = { buttons: 'Wood buttons in a groove', figure8: 'Figure-8 fasteners', zclips: 'Z-clips in a kerf', 'buttons-figure8': 'Wood buttons on the end aprons, figure-8s on the long aprons' };
export const ENGINEERING_NOTE = 'Joinery sizes and checks are geometry and rules of thumb for the shop, not an engineering rating: they don’t establish that a piece is strong enough for its use.';

export interface Joint { id: string; kind: BaseJoinery | 'through-tenon' | 'breadboard' | 'bolt' | 'screws'; label: string; from: string; into: string; count: number; detail: string; clearance: number; minutesEach: number }
export interface Component {
  name: string; role: TablePart['role']; qty: number;
  finished: { l: number; w: number; t: number };
  rough: { l: number; w: number; t: number; nominal: string; laminations: number };
  bfEach: number; grain: string; joints: string[]; note?: string;
  /** The part's species when it has its own (6.6b). */
  species?: string;
}
export interface Fastener { name: string; qty: number; spec: string; for: string }
export interface Engineering {
  joints: Joint[];
  components: Component[];
  fasteners: Fastener[];
  movement: { top: number; slot: number; note: string; /** Wood buttons: the fit the joint, hardware and drawing all use. */ button?: ReturnType<typeof buttonFit>; figure8?: ReturnType<typeof figure8Fit> };
  checks: string[];
  minutes: { label: string; minutes: number }[];
  hours: number;
  /** The standards' hours for the same work (legs, aprons, stretchers, attachment), for comparison. */
  standardsHours: number;
  bf: { finished: number; rough: number; withWaste: number };
  note: string;
}

export interface Allowance { length: number; width: number; waste: number }
export const defaultAllowance: Allowance = { length: 1, width: 0.25, waste: 0.15 };

/** Nominal rough thickness for a finished thickness (in quarters), and how many layers a thick part is glued up from. */
export function roughThickness(finished: number): { t: number; nominal: string; laminations: number } {
  const steps: [number, number, string][] = [[0.8125, 1, '4/4'], [1.0625, 1.25, '5/4'], [1.3125, 1.5, '6/4'], [1.75, 2, '8/4'], [2.5, 3, '12/4'], [3.25, 4, '16/4']];
  for (const [max, t, nominal] of steps) if (finished <= max) return { t, nominal, laminations: 1 };
  // Thicker than 16/4 mills to: glued up from 8/4
  const n = Math.ceil(finished / 1.75);
  return { t: n * 2, nominal: `${n} × 8/4 glued up`, laminations: n };
}
const r16 = (v: number) => Math.round(v * 16) / 16;
/** A tenon a third of the stock's thickness, to the nearest 1/16", at least 1/4". */
export const tenonThickness = (stock: number) => Math.max(0.25, r16(stock / 3));


/**
 * Festool Domino loose tenons (DF 500): the size for the rail's thickness (about a third of it), the depth
 * into the leg (the deepest DF 500 setting that stays clear of the mortise coming in from the other face,
 * or of the far face), and the rest of the Domino's length in the rail end.
 */
/**
 * Plan clearance from a corner block's 5/16" hanger bolt, run along the leg's diagonal from its inside corner,
 * to the nearest apron mortise (Domino or tenon) in the leg. The mortises are symmetric about the diagonal, so
 * the nearest point is the mortise's inner corner: (leg - depth, set + rail/2 + mortise/2) from the outside faces.
 * Null where the joint isn't a mortise (dowels, screws).
 */
export function boltClearance(t: DiningTable, leg: number): number | null {
  const kind = t.joinery ?? 'mortise-tenon';
  let depth: number, thick: number;
  if (kind === 'loose-tenon') {
    const dm = dominoFor(APRON_T, leg - (APRON_SET + (APRON_T + dominoFor(APRON_T, 9)!.t / 25.4) / 2));
    if (!dm) return null;
    depth = dm.leg / 25.4; thick = dm.t / 25.4;
  } else if (kind === 'mortise-tenon') { depth = (t.tenonLength ?? 1) + 1 / 16; thick = tenonThickness(APRON_T); }
  else return null;
  const x = leg - depth, y = APRON_SET + APRON_T / 2 + thick / 2;
  return (x - y) / Math.SQRT2 - 5 / 32;
}

export const DOMINO_DEPTHS = [12, 15, 20, 25, 28] as const;
const DOMINOS: { t: number; w: number; lengths: number[] }[] = [
  { t: 5, w: 19, lengths: [30] }, { t: 6, w: 20, lengths: [40] }, { t: 8, w: 22, lengths: [40, 50] }, { t: 10, w: 24, lengths: [50] },
];
export function dominoFor(railThick: number, roomInLeg: number): { t: number; w: number; length: number; leg: number; rail: number } | null {
  const mm = railThick * 25.4;
  const d = mm >= 28 ? DOMINOS[3] : mm >= 22 ? DOMINOS[2] : mm >= 18 ? DOMINOS[1] : DOMINOS[0];
  // Into the leg: the deepest setting that leaves 1/32" before the other mortise (or the far face)
  const leg = [...DOMINO_DEPTHS].reverse().find((x) => x / 25.4 <= roomInLeg - 1 / 32);
  if (!leg) return null;
  // The longest Domino whose other half fits the deepest setting in the rail end
  const length = [...d.lengths].reverse().find((L) => L - leg <= 28) ?? d.lengths[0];
  const rail = DOMINO_DEPTHS.find((x) => x >= length - leg) ?? 28;
  return { t: d.t, w: d.w, length, leg, rail };
}

/** Everything about how the piece goes together. */
export function engineer(t: DiningTable, allowance: Allowance = defaultAllowance): Engineering {
  const parts = tableParts(t).filter((p) => p.role !== 'cushion' && p.role !== 'metal');
  const kind: BaseJoinery = t.joinery ?? 'mortise-tenon';
  const attach: TopAttach = t.topAttach ?? 'buttons';
  const joints: Joint[] = [];
  const checks: string[] = [];
  const fasteners: Fastener[] = [];
  const jointsOf = new Map<string, string[]>();
  const add = (j: Omit<Joint, 'id'>) => {
    const id = `J${joints.length + 1}`;
    joints.push({ ...j, id });
    for (const n of [j.from, j.into]) jointsOf.set(n, [...(jointsOf.get(n) ?? []), id]);
  };
  const legs = parts.find((p) => p.role === 'leg');
  const tt = tenonThickness(APRON_T);
  // Rails (aprons, stretchers, shelf rails) into the legs
  const rails = parts.filter((p) => (p.role === 'apron' || p.role === 'stretcher') && legs);
  for (const r of rails) {
    const ends = 2 * r.qty;
    const height = r.width;
    if (kind === 'mortise-tenon') {
      // The centre stretcher of an H goes into the side of an end stretcher: a stub tenon that leaves 3/8" behind its mortise
      const centre = /center/i.test(r.name), host = centre ? (rails.find((x) => /Stretcher, end/.test(x.name))?.thick ?? r.thick) : 0;
      const len = centre ? centreTenon(host) : r.role === 'apron' ? (t.tenonLength ?? 1) : 1, w = Math.max(0.75, height - (r.role === 'apron' ? 0.75 : 0.5));
      add({ kind, label: `${r.name} into the ${centre ? 'end stretchers' : 'legs'}`, from: r.name, into: centre ? 'Stretcher, end' : legs!.name, count: ends, detail: `Tenon ${fmtIn(tt)} thick × ${fmtIn(w)} wide × ${fmtIn(len)} long${r.role === 'apron' ? ', with a 3/8" haunch at the top' : ''}; mortise ${fmtIn(len + 1 / 16)} deep${centre ? `, leaving ${fmtIn(host - len - 1 / 16)} of the ${fmtIn(host)} end stretcher` : ''}`, clearance: 0.005, minutesEach: 18 });
    } else if (kind === 'loose-tenon') {
      // Aprons meet another apron's mortise inside the leg; stretchers are offset so theirs don't meet, and the
      // centre stretcher of an H goes into the side of an end stretcher
      const host = /center/i.test(r.name) ? (rails.find((x) => /Stretcher, end/.test(x.name))?.thick ?? r.thick) : legs!.width;
      const room = r.role === 'apron' ? legs!.width - (APRON_SET + (APRON_T + dominoFor(r.thick, 9)!.t / 25.4) / 2) : host - 0.25 + 1 / 32;
      const dm = dominoFor(r.thick, room);
      // Two stacked when they fit with 10 mm between and 8 mm to each edge
      const n = dm && 2 * dm.w + 10 + 16 <= height * 25.4 ? 2 : 1;
      if (!dm) checks.push(`No room for a Domino in ${r.name.toLowerCase()} where it meets the other mortise: stagger them in height or use dowels.`);
      else {
        const mm = (v: number) => `${Math.round(v * 25.4 * 10) / 10} mm`;
        const hmm = height * 25.4, pitch = dm.w + 10;
        const centres = n === 2 ? [hmm / 2 - pitch / 2, hmm / 2 + pitch / 2] : [hmm / 2];
        const at = `centred ${centres.map((c) => `${Math.round(c * 10) / 10} mm`).join(' and ')} down from the rail's top edge, in the middle of its thickness`;
        const left = r.role === 'apron'
          ? `the two aprons' mortises stay ${mm(room - dm.leg / 25.4)} apart in the leg`
          : `leaves ${mm(host - dm.leg / 25.4)} of the ${fmtIn(host)} ${/center/i.test(r.name) ? 'end stretcher' : 'leg'} behind the mortise`;
        const railLeft = `${mm(r.thick / 2 - dm.t / 50.8)} each side of the mortise in the rail`;
        add({ kind, label: `${r.name} into the ${/center/i.test(r.name) ? 'end stretchers' : 'legs'}`, from: r.name, into: /center/i.test(r.name) ? 'Stretcher, end' : legs!.name, count: ends * n, detail: `${n} Festool Domino${n > 1 ? 's' : ''} ${dm.t} × ${dm.length} per end, ${at}: ${dm.leg} mm deep in the ${/center/i.test(r.name) ? 'end stretcher' : 'leg'} (tight setting), ${dm.rail} mm in the rail end (middle setting, for alignment); ${left}; ${railLeft}; DF 500`, clearance: 0.005, minutesEach: 6 });
        fasteners.push({ name: 'Festool Dominos', qty: ends * n, spec: `${dm.t} × ${dm.length} mm`, for: r.name });
      }
    } else if (kind === 'pocket-screw') {
      const n = height >= 4 ? 2 : 1;
      add({ kind, label: `${r.name} into the legs`, from: r.name, into: legs!.name, count: ends * n, detail: `${n} pocket screw${n > 1 ? 's' : ''} per end from the inside face, glued; a corner block screwed across each inside corner`, clearance: 0.01, minutesEach: 3 });
      fasteners.push({ name: 'Pocket screws', qty: ends * n, spec: '1-1/4" coarse thread', for: r.name });
    } else {
      const n = Math.max(2, Math.floor((height - 1) / 1.5) + 1);
      add({ kind, label: `${r.name} into the legs`, from: r.name, into: legs!.name, count: ends * n, detail: `${n} dowels per end, 3/8" × 2", holes 1-1/16" deep each side`, clearance: 0.01, minutesEach: 5 });
      fasteners.push({ name: 'Fluted dowels', qty: ends * n, spec: '3/8" × 2"', for: r.name });
    }
  }
  // Two tenons meeting inside a leg: mitre their ends
  if (legs && kind === 'mortise-tenon' && parts.some((p) => p.role === 'apron')) {
    const room = legs.width - (0.75 + (APRON_T + tt) / 2);
    if ((t.tenonLength ?? 1) + 1 / 16 > room) checks.push(`The apron tenons meet inside a ${fmtIn(legs.width)} leg: mitre their ends (or shorten them to ${fmtIn(Math.max(0.5, Math.floor((room - 1 / 16) * 16 + 1e-9) / 16))}).`);
    const wall = (legs.width - tt) / 2 - 0.0625;
    if (APRON_T - tt < 0.375) checks.push('Tenon shoulders under 3/16" a side: thin cheeks.');
    if (wall < 0.25) checks.push(`Mortise walls under 1/4" in a ${fmtIn(legs.width)} leg.`);
  }
  if (kind === 'pocket-screw' && !isBench(t) && t.length > 48) checks.push('Pocket screws in a dining-size base: the least rigid of the choices when it’s leaned on and dragged. Corner blocks help; mortise and tenon or loose tenons hold up better (rule of thumb).');
  if (legs && kind === 'mortise-tenon' && tt < 0.3125 && (t.legSize ?? 0) >= 2) checks.push(`Tenons ${fmtIn(tt)} thick: at the thin end of the rule of thumb (a third of the rail).`);
  // Trestle and pedestal bases
  const post = parts.find((p) => p.role === 'post');
  if (post) {
    add({ kind: 'through-tenon', label: 'Trestle posts through the feet and the top cleats', from: post.name, into: 'Foot / cleat', count: 2 * post.qty, detail: `Through tenons ${fmtIn(r16(post.thick / 3))} thick, wedged; ${fmtIn(1 / 32)} wider at the outside for the wedges`, clearance: 0.005, minutesEach: 40 });
    const str = parts.find((p) => p.role === 'stretcher');
    if (str) { add({ kind: 'bolt', label: 'Stretcher to the posts (knock-down)', from: str.name, into: post.name, count: 2, detail: 'Bed bolts with barrel nuts, the stretcher tenoned 3/4" into the posts', clearance: 0.01, minutesEach: 25 }); fasteners.push({ name: 'Bed bolts with barrel nuts', qty: 2, spec: '3/8" × 6"', for: 'Stretcher' }); }
  }
  const col = parts.find((p) => p.role === 'column');
  if (col) { add({ kind: 'bolt', label: 'Pedestal column to its feet', from: col.name, into: 'Feet', count: col.qty, detail: 'Feet half-lapped in a cross, bolted up through the column with a 1/2" threaded rod', clearance: 0.01, minutesEach: 60 }); fasteners.push({ name: 'Threaded rod, washers and nuts', qty: col.qty, spec: '1/2" × length to suit', for: 'Pedestal' }); }
  // Breadboard ends: the tongue glued at the middle only, pegged through elongated holes outside it
  const bb = parts.find((p) => p.role === 'breadboard');
  const mv = t.width * movementCoef(t.species) * 4;
  if (bb) add({ kind: 'breadboard', label: 'Breadboard ends on the top', from: 'Top', into: bb.name, count: bb.qty, detail: `Full-width tongue 3/8" × 1-1/2" with three 2" tenons; glued only at the center tenon; pegs through holes elongated ${fmtIn(r16(mv / 2 + 1 / 16))} each way outside the center`, clearance: 0.01, minutesEach: 120 });
  // Corner blocks: screwed to both aprons, a hanger bolt into the leg
  const blocks = parts.find((p) => p.role === 'block');
  if (blocks && legs) {
    const cb = cornerBlock(legs.width, t.apron);
    const bolt = Math.ceil((CB_T + cb.gap + Math.min(1.75, 0.6 * legs.width)) * 2) / 2;
    const clear = boltClearance(t, legs.width);
    if (clear != null && clear < 1 / 16) checks.push(`The corner-block hanger bolt comes within ${fmtIn(Math.max(0, clear))} of an apron joint in the leg: shorten the joint or leave the bolt out.`);
    add({ kind: 'screws', label: 'Corner blocks to the aprons and legs', from: blocks.name, into: `Aprons and ${legs.name.toLowerCase()}`, count: blocks.qty, detail: `Glued and screwed to both aprons, 2 screws each side square to the apron face, counterbored 3/8"; a ${fmtIn(bolt)} hanger bolt through the middle into the leg's inside corner (chamfer the corner 1/2" so it starts square), washer and nut drawn tight after the glue-up${clear != null ? `; in plan the bolt (on the leg's diagonal) passes ${(clear * 25.4).toFixed(1)} mm clear of the nearest apron ${(t.joinery ?? 'mortise-tenon') === 'loose-tenon' ? 'Domino mortise' : 'mortise'}` : ''}`, clearance: 0, minutesEach: 20 });
    fasteners.push({ name: 'Screws for the corner blocks', qty: 4 * blocks.qty, spec: '#10 × 2" flat head', for: blocks.name }, { name: 'Hanger bolts, washers and nuts', qty: blocks.qty, spec: `5/16-18 × ${fmtIn(bolt)}`, for: blocks.name });
  }
  // The top held on so it can move
  const top = parts.find((p) => p.role === 'top');
  const aprons = parts.filter((p) => p.role === 'apron');
  const slot = r16(mv / 2 + 1 / 16);
  if (top && !t.metal) {
    const perimeter = aprons.reduce((s, a) => s + a.length * a.qty, 0) || (t.length + t.width) * 2 * 0.6;
    const n = Math.max(aprons.length ? 2 * aprons.reduce((s, a) => s + a.qty, 0) : 6, Math.ceil(perimeter / 12));
    if (attach === 'buttons') {
      const bf = buttonFit(mv, APRON_T);
      if (!bf.ok) checks.push(`Wood buttons: a ${fmtIn(r16(mv))} top movement leaves the tongue only ${fmt32(Math.max(0, bf.minEngage))} in a ${fmtIn(bf.grooveD)} groove: use figure-8s or Z-clips on the long aprons, or a thicker apron.`);
      fasteners.push({ name: 'Wood buttons (shop-made)', qty: n, spec: `3/4" × 1-1/4" × 2", tongue ${fmt32(bf.tongueT)} thick × ${fmtIn(bf.tongueL)} long, its top face ${fmt32(bf.tongueFromTop)} below the button's top`, for: 'Top' }, { name: 'Screws for the buttons', qty: n, spec: '#8 × 1-1/4" flat head', for: 'Top' }, { name: 'Screws fixing the top at the middle of each end apron', qty: 2, spec: '#8 × 1-1/2" flat head, up through a counterbored hole in the apron', for: 'Top' });
      add({ kind: 'screws', label: 'Top to the base: buttons', from: 'Top', into: 'Aprons', count: n, detail: `Groove ${fmtIn(bf.grooveW)} wide × ${fmtIn(bf.grooveD)} deep in the inside face of every apron, its top edge ${fmtIn(bf.grooveBelow)} below the apron top. Fix the top with one screw at the middle of each end apron, so each long edge moves ${fmt32(bf.travel)} at most. Long aprons: set each button's tongue to leave ${fmt32(bf.gap.dry)} at the groove bottom when assembled in a heated shop in winter (${fmt32(bf.gap.mid)} in spring or fall, ${fmt32(bf.gap.humid)} in humid summer); the tongue then stays at least ${fmt32(Math.max(0, bf.minEngage))} in the groove at full summer width. End aprons: tongue to ${fmt32(bf.gap.dry)} off the bottom; the button slides along the groove.`, clearance: bf.gap.dry, minutesEach: 6 });
    } else if (attach === 'buttons-figure8') {
      // Buttons on the end aprons (the top slides along them), figure-8s on the long aprons (they take the movement)
      const bf = buttonFit(mv, APRON_T), f8 = figure8Fit(mv);
      const per = (a: TablePart) => a.qty * Math.max(2, Math.ceil(a.length / 12));
      const nB = aprons.filter((a) => /end/i.test(a.name)).reduce((x, a) => x + per(a), 0);
      const nF = aprons.filter((a) => !/end/i.test(a.name)).reduce((x, a) => x + per(a), 0);
      if (!f8.ok) checks.push(`Figure-8s: a ${fmtIn(r16(mv))} top moves each long edge ${fmt32(f8.travel)}, more than a ${fmtIn(f8.arm)} figure-8 can follow: use slotted cleats on the long aprons.`);
      fasteners.push(
        { name: 'Wood buttons (shop-made), end aprons', qty: nB, spec: `3/4" × 1-1/4" × 2", tongue ${fmt32(bf.tongueT)} thick × ${fmtIn(bf.tongueL)} long, its top face ${fmt32(bf.tongueFromTop)} below the button's top`, for: 'Top' },
        { name: 'Screws for the buttons', qty: nB, spec: '#8 × 1-1/4" flat head', for: 'Top' },
        { name: 'Figure-8 desktop fasteners, long aprons', qty: nF, spec: `steel, screw centres at least ${fmtIn(f8.arm)} apart, with #8 × 5/8" screws`, for: 'Top' },
        { name: 'Screws fixing the top at the middle of each end apron', qty: 2, spec: '#8 × 1-1/2" flat head, up through a counterbored hole in the apron', for: 'Top' });
      add({ kind: 'screws', label: 'Top to the end aprons: buttons', from: 'Top', into: 'End aprons', count: nB, detail: `Groove ${fmtIn(bf.grooveW)} wide × ${fmtIn(bf.grooveD)} deep in the inside face of the end aprons only, its top edge ${fmtIn(bf.grooveBelow)} below the apron top. Fix the top with one screw at the middle of each end apron. Buttons ${fmt32(bf.gap.dry)} off the groove bottom in any season: the top slides along these aprons; keep the buttons clear of the middle screw.`, clearance: bf.gap.dry, minutesEach: 6 });
      add({ kind: 'screws', label: 'Top to the long aprons: figure-8s', from: 'Top', into: 'Long aprons', count: nF, detail: `${nF / 2} per long apron, evenly spaced. ${fmtIn(f8.recess)} Forstner recess as deep as the fastener is thick, centred on the apron's inside top edge (half the bore breaks out the inside face); small lobe screwed down into the apron, large lobe out past the inside face, screwed up into the top. Each long edge moves ${fmt32(f8.travel)}: set the arm at ${f8.set.dry}° to the apron when assembled in a heated shop in winter (${f8.set.mid}° in spring or fall, ${f8.set.humid}° in humid summer); it then swings between ${Math.round(f8.range.dry[0])}° and ${f8.set.dry}° through the year.`, clearance: f8.travel, minutesEach: 5 });
    } else if (attach === 'figure8') {
      fasteners.push({ name: 'Figure-8 desktop fasteners', qty: n, spec: 'steel, with #8 × 5/8" screws', for: 'Top' });
      add({ kind: 'screws', label: 'Top to the base: figure-8 fasteners', from: 'Top', into: 'Aprons', count: n, detail: `Recessed in the apron tops with a Forstner bit; each pivots up to ${fmtIn(slot)} as the top moves`, clearance: slot, minutesEach: 4 });
    } else {
      fasteners.push({ name: 'Z-clip tabletop fasteners', qty: n, spec: 'steel, with #8 × 5/8" screws', for: 'Top' });
      add({ kind: 'screws', label: 'Top to the base: Z-clips', from: 'Top', into: 'Aprons', count: n, detail: `Kerf 1/8" × 3/8" deep, 3/8" below the apron tops; clips set ${fmtIn(slot)} back from the kerf bottom on the long aprons`, clearance: slot, minutesEach: 3 });
    }
  }
  if (t.leaves) fasteners.push({ name: 'Table slides (equalizer)', qty: 1, spec: `to open ${t.leaves * t.leafWidth}"`, for: 'Leaves' }, { name: 'Leaf alignment pins and sockets', qty: 4 * (t.leaves + 1), spec: 'brass', for: 'Leaves' }, { name: 'Table locks', qty: 2, spec: '', for: 'Leaves' });
  fasteners.push({ name: 'Felt or nylon glides', qty: t.base === 'legs' ? 4 : t.base === 'trestle' ? 4 : t.base === 'pedestal' ? 4 : 8, spec: 'nail-in or screw-in', for: 'Feet' });
  // Components: finished and rough
  const components: Component[] = parts.filter((p) => p.role !== 'leaf' || t.leaves).map((p) => {
    // Sizes with the grain (a cross-grain part turned, 6.6b), for the cut list; the part's physical sizes are unchanged
    const cut = cutSize(p);
    const thin = Math.min(cut.width, p.thick), wide = Math.max(cut.width, p.thick);
    const rt = roughThickness(thin);
    const rough = { l: cut.length + allowance.length, w: wide + allowance.width, t: rt.t, nominal: rt.nominal, laminations: rt.laminations };
    return { name: p.name, role: p.role, qty: p.qty, ...(p.species ? { species: p.species } : {}), finished: { l: cut.length, w: wide, t: thin }, rough, bfEach: Math.round((rough.l * rough.w * rough.t) / 144 * 100) / 100, grain: `${p.species && p.species !== t.species ? `${p.species}; ` : ''}${p.grain === 'width' ? 'across the part (chosen)' : p.role === 'top' || p.role === 'leaf' ? 'Along the top’s length; boards edge-glued, growth rings alternated' : 'Along the length'}`, joints: jointsOf.get(p.name) ?? [], ...(p.note ? { note: p.note } : {}) };
  });
  const bfFinished = parts.reduce((s, p) => s + (p.length * p.width * p.thick) / 144 * p.qty, 0);
  const bfRough = components.reduce((s, c) => s + c.bfEach * c.qty, 0);
  // Checks: rules of thumb
  if (legs) {
    const ratio = legs.length / Math.max(0.5, legs.width);
    if (ratio > 14 && stretchersOf(t) === 'none') checks.push(`Legs ${fmtIn(legs.width)} square and ${fmtIn(legs.length)} long (${Math.round(ratio)}:1) with no stretchers: may rack; consider stretchers or a heavier leg (rule of thumb).`);
  }
  if (t.base === 'legs' && aprons.length) {
    const over = (t.length - (aprons[0]?.length ?? t.length)) / 2;
    if (over > 14) checks.push(`The top overhangs the base about ${fmtIn(over)} at the ends: check it doesn’t tip under a weight at the edge.`);
    if ((t.apronArch ?? 0) > t.apron * 0.45) checks.push(`The apron arch rises ${fmtIn(t.apronArch!)} of a ${fmtIn(t.apron)} apron: leave at least half the apron at the middle.`);
  }
  if (mv > 0.375 && !bb && t.width > 30) checks.push(`The top will move about ${fmtIn(r16(mv))} across its width through the year: every fastener has to allow it.`);
  if (isBench(t) && t.length > 60 && stretchersOf(t) === 'none' && (!t.shelf || t.shelf === 'none')) checks.push('A long bench with no stretchers or shelf rails: may rack when sat on from the end.');
  // Labor: joints, plus milling and fitting by component
  const minutes = joints.map((j) => ({ label: `${j.label} (${j.count} × ${j.minutesEach} min)`, minutes: j.count * j.minutesEach }));
  const shaped = (t.leg === 'sabre' || t.leg === 'custom') ? 4 * 45 : t.leg === 'tapered' || t.leg === 'tapered4' ? 4 * (t.leg === 'tapered4' ? 30 : 20) : 0;
  if (shaped) minutes.push({ label: `Shaping the legs (${t.leg})`, minutes: shaped });
  if ((t.apronArch ?? 0) > 0) minutes.push({ label: 'Arching the aprons (template, bandsaw, flush trim)', minutes: 30 + 10 * aprons.reduce((s, a) => s + a.qty, 0) });
  if ((t.stretcherArch ?? 0) > 0) minutes.push({ label: 'Arching the stretchers', minutes: 20 + 10 * parts.filter((p) => p.role === 'stretcher').reduce((s, a) => s + a.qty, 0) });
  minutes.push({ label: `Milling the base parts from rough (${Math.round(bfRough - (components.find((c) => c.role === 'top')?.bfEach ?? 0))} BF)`, minutes: Math.round(12 * components.filter((c) => c.role !== 'top' && c.role !== 'leaf' && c.role !== 'breadboard').reduce((s, c) => s + c.qty, 0)) });
  const hours = Math.round(minutes.reduce((s, m) => s + m.minutes, 0) / 6) / 10;
  const S = tableStandards;
  const standardsHours = t.base === 'legs' ? 4 * (t.leg === 'square' ? S.legSquare : t.leg === 'turned' ? S.legTurned : S.legTapered) + 4 * S.apronEach + (stretchersOf(t) === 'none' ? 0 : 3 * S.stretcherEach + (stretchersOf(t) === 'box' ? S.stretcherEach : 0)) + S.attach + (t.breadboard ? S.breadboard : 0)
    : (t.base === 'trestle' ? S.trestle : t.base === 'pedestal' ? S.pedestal : S.doublePedestal) + S.attach + (t.breadboard ? S.breadboard : 0);
  return {
    joints, components, fasteners,
    movement: { top: r16(mv), slot, ...((attach === 'buttons' || attach === 'buttons-figure8') && !t.metal ? { button: buttonFit(mv, APRON_T) } : {}), ...(attach === 'buttons-figure8' && !t.metal ? { figure8: figure8Fit(mv) } : {}), note: `${t.species}, ${fmtIn(t.width)} wide: about ${fmtIn(r16(mv))} of seasonal movement across the width (a 4% change in moisture). ${attach === 'buttons-figure8' && !t.metal ? `With the top fixed at the middle of each end apron, each long edge moves up to ${fmt32(figure8Fit(mv).travel)} toward or away from its apron; the figure-8s on the long aprons swing to follow it, and the top slides along the end aprons' buttons.` : attach === 'buttons' && !t.metal ? `With the top fixed at the middle of each end apron, each long edge moves up to ${fmt32(buttonFit(mv, APRON_T).travel)} toward or away from its apron; the buttons on the long aprons take it in their groove.` : `Each fastener allows ${fmtIn(slot)}.`}` },
    checks, minutes, hours, standardsHours: Math.round(standardsHours * 10) / 10,
    bf: { finished: Math.round(bfFinished * 10) / 10, rough: Math.round(bfRough * 10) / 10, withWaste: Math.round(bfRough * (1 + allowance.waste) * 10) / 10 },
    note: ENGINEERING_NOTE,
  };
}

/** A floating panel's gap: how much it moves across its width, and the room to leave each side. */
/**
 * A shop-made wood button in a groove in the apron, sized for the top's movement. The top is fixed at the middle of each
 * end apron, so each long edge moves half the total, toward or away from its apron: that travel is taken by the tongue
 * sliding in and out of the long aprons' groove. On the end aprons the tongue slides along the groove instead.
 * Set at assembly by the season: the gap at the groove's bottom is what the edge can still move inward.
 */
/** To the 1/32 on the safe side: travel and gaps up, engagement down. */
const up32 = (v: number) => Math.ceil(v * 32 - 1e-9) / 32, down32 = (v: number) => Math.floor(v * 32 + 1e-9) / 32;
export function buttonFit(movement: number, apronT: number) {
    const travel = up32(movement / 2);
  const grooveW = 1 / 4, grooveBelow = 3 / 8;
  // Leave at least 3/8" of apron behind the groove
  const grooveD = Math.max(1 / 4, Math.min(1 / 2, Math.floor((apronT - 3 / 8) * 16) / 16));
  const tongueT = 7 / 32, tongueL = grooveD;
  const minGap = 1 / 16;
  // Bottom gap at assembly: dry (heated shop, winter: the top near its narrowest), mid-season, humid (summer)
  const gap = { dry: minGap, mid: up32(minGap + travel / 2), humid: up32(minGap + travel) };
  // Least engagement once the top has moved its full range from a dry-season assembly (the worst case in a heated shop)
  const minEngage = down32(grooveD - gap.dry - travel);
  // The button's top face sits 1/32" below the apron top while its tongue bears on the groove's top, so the screw draws the top down onto the aprons
  const tongueFromTop = grooveBelow - 1 / 32;
  return { travel, grooveW, grooveD, grooveBelow, tongueT, tongueL, gap, minEngage, tongueFromTop, ok: minEngage >= 1 / 16 };
}

/**
 * A steel figure-8 fastener on a long apron: the small lobe screwed into a recess centred on the apron's inside edge (the
 * pivot), the large lobe out past the inside face, screwed up into the top. As the top's edge moves toward or away from the
 * apron the arm swings; its reach past the face is arm × sin(angle to the apron). Set by the assembly season, the arm must
 * stay between 20° (the lobe still clear of the apron) and 80° (still able to swing) over the full travel.
 */
export function figure8Fit(movement: number, arm = 3 / 4) {
  const travel = up32(movement / 2);
  const deg = (r: number) => (r * 180) / Math.PI, sin = (d: number) => Math.sin((d * Math.PI) / 180);
  const reach = (startDeg: number, by: number) => { const v = sin(startDeg) + by / arm; return v > 1 ? 90 : v < 0 ? 0 : deg(Math.asin(v)); };
  // Dry (winter, heated shop): the top will widen, the edge moves toward the apron and the arm closes toward the apron line
  const set = { dry: 60, mid: 45, humid: 30 };
  const range = { dry: [reach(60, -travel), 60], mid: [reach(45, -travel / 2), reach(45, travel / 2)], humid: [30, reach(30, travel)] };
  const ok = Object.values(range).every(([a, b]) => a >= 20 && b <= 80);
  return { travel, arm, set, range, ok, recess: 3 / 4 };
}

export function panelGap(width: number, species: string): { movement: number; eachSide: number } {
  const m = width * movementCoef(species) * 4;
  return { movement: r16(m), eachSide: Math.max(1 / 16, r16(m / 2)) };
}

/* ---------- Flat outlines for a CNC (prepared now, for when there is one) ---------- */

export interface Outline { name: string; qty: number; thick: number; pts: [number, number][]; holes?: { x: number; y: number; w: number; h: number; depth: number; note: string }[]; /** P1, P2… as on the engineering set. */ id?: string; /** Which way the grain runs on the outline. */ grain?: string }
/** A part's flat shape, in inches: aprons (with any arch) and stretchers with their tenons, shaped legs, the top. */
export function componentOutlines(t: DiningTable): Outline[] {
  const out: Outline[] = [];
  for (const p of tableParts(t)) {
    if (p.role === 'apron' || p.role === 'stretcher') {
      const rise = p.role === 'apron' ? t.apronArch ?? 0 : t.stretcherArch ?? 0;
      const L = p.length, H = p.width, ten = 1;
      const pts: [number, number][] = [[0, 0.375], [ten, 0.375], [ten, 0]];
      // The bottom edge between the tenons: straight, or a shallow arc
      const n = rise > 0 ? 24 : 1;
      for (let i = 0; i <= n; i++) { const x = ten + ((L - 2 * ten) * i) / n; const u = (x - L / 2) / ((L - 2 * ten) / 2); pts.push([x, rise > 0 ? rise * (1 - u * u) : 0]); }
      pts.push([L - ten, 0], [L - ten, 0.375], [L, 0.375], [L, H - 0.375], [L - ten, H - 0.375], [L - ten, H], [ten, H], [ten, H - 0.375], [0, H - 0.375]);
      out.push({ name: p.name, qty: p.qty, thick: p.thick, pts: rise > 0 ? pts : pts.filter((q, i, a) => i === 0 || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1]) });
    } else if (p.role === 'leg' && p.sideProfile) {
      out.push({ name: p.name, qty: p.qty, thick: p.thick, pts: p.sideProfile.map(([x, y]) => [x, y] as [number, number]), holes: [{ x: 0, y: p.length - (t.apron - 0.375), w: tenonThickness(APRON_T), h: t.apron - 0.75, depth: 1 + 1 / 16, note: 'Mortise for the apron' }] });
    } else if (p.role === 'top' && !p.outline) {
      out.push({ name: p.name, qty: p.qty, thick: p.thick, pts: [[0, 0], [p.length, 0], [p.length, p.width], [0, p.width]] });
    } else if (p.role === 'top' && p.outline) {
      const minX = Math.min(...p.outline.map((q) => q[0])), minZ = Math.min(...p.outline.map((q) => q[1]));
      out.push({ name: p.name, qty: p.qty, thick: p.thick, pts: p.outline.map(([x, z]) => [x - minX, z - minZ] as [number, number]) });
    }
  }
  return out;
}

/**
 * The outlines as a DXF (inches), each part on its own layer, laid out side by side, each labelled with
 * its ID, name, quantity, finished size and thickness, with a line showing the grain. Prepared geometry
 * only: no toolpaths, and not checked against any machine or controller (none is chosen yet).
 */
export function outlinesDxf(list: Outline[]): string {
  const lines: string[] = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '1', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  const text = (layer: string, x: number, y: number, h: number, t: string) => lines.push('0', 'TEXT', '8', layer, '10', x.toFixed(4), '20', y.toFixed(4), '40', String(h), '1', t);
  text('NOTES', 0, 6, 0.6, 'Cabinet Studio part outlines, inches. Geometry only: no toolpaths; not verified for any CNC or controller.');
  let ox = 0;
  list.forEach((o, i) => {
    const id = o.id ?? `P${i + 1}`;
    const layer = `${id}_${o.name.replace(/[^A-Za-z0-9]+/g, '_')}`.slice(0, 30) || 'PART';
    const xs = o.pts.map((p) => p[0]), ys = o.pts.map((p) => p[1]);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    lines.push('0', 'LWPOLYLINE', '8', layer, '90', String(o.pts.length), '70', '1');
    for (const [x, y] of o.pts) lines.push('10', (x + ox).toFixed(4), '20', y.toFixed(4));
    for (const hl of o.holes ?? []) {
      lines.push('0', 'LWPOLYLINE', '8', `${layer}_POCKET_${String(hl.depth).replace('.', 'p')}`, '90', '4', '70', '1');
      for (const [x, y] of [[hl.x, hl.y], [hl.x + hl.w, hl.y], [hl.x + hl.w, hl.y + hl.h], [hl.x, hl.y + hl.h]]) lines.push('10', (x + ox).toFixed(4), '20', y.toFixed(4));
    }
    // The grain, as a line along the part (annotation only)
    lines.push('0', 'LINE', '8', `${layer}_GRAIN`, '10', (ox + w * 0.15).toFixed(4), '20', (h / 2).toFixed(4), '11', (ox + w * 0.85).toFixed(4), '21', (h / 2).toFixed(4));
    text(`${layer}_LABEL`, ox, -1.2, 0.45, `${id} ${o.name} x${o.qty}`);
    text(`${layer}_LABEL`, ox, -2, 0.35, `${w.toFixed(3)} x ${h.toFixed(3)} x ${o.thick.toFixed(3)} in; grain ${o.grain ?? 'along the length'}`);
    ox += w + 4;
  });
  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}
