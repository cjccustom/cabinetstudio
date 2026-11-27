// Arranging picked cabinets on one wall: lining them up (tops, bottoms, centers, fronts, backs),
// spacing them (equal gaps, packed together), sizing them (equal widths, or a run fitted between two
// fixed ends), and lining up their rows (rails and drawer fronts across cabinets side by side).
// Every operation respects locked sizes and locked rows, works all or nothing, and says why when it
// can't be done instead of bending a cabinet to make it fit. Sizes come out in sixteenths, the run
// still adding up exactly.
import type { Cabinet, Project } from './types';
import { extentsOf } from './layout';
import { layoutRows } from './parts';
import { isLocked } from './cabinetProps';
import { fmt } from '../units';

export interface ArrangeResult { cabinets: Cabinet[]; problems: string[] }
const done = (p: Project, cabinets: Cabinet[]): ArrangeResult => ({ cabinets, problems: [] });
const fail = (p: Project, ...problems: string[]): ArrangeResult => ({ cabinets: p.cabinets, problems });
const r16 = (v: number) => Math.round(v * 16) / 16;
/** The narrowest a cabinet is made by resizing it. */
export const MIN_WIDTH = 6;

/** The picked cabinets on one wall, left to right, with their full extents (end panels included). */
function run(p: Project, ids: string[]) {
  const cabs = p.cabinets.filter((c) => ids.includes(c.id));
  const walls = new Set(cabs.map((c) => c.wall));
  const free = cabs.filter((c) => c.island || (c.wallInset ?? 0) > 0);
  return {
    cabs, wall: walls.size === 1 ? cabs[0]?.wall : null, free,
    items: cabs.map((c) => { const e = extentsOf(p.room, p.cabinets, c, p.settings); return { c, left: e.left, right: e.right, l: c.offset - e.left, r: c.offset + c.width + e.right }; }).sort((a, b) => a.l - b.l),
  };
}
const replace = (p: Project, changed: Map<string, Partial<Cabinet>>) => p.cabinets.map((c) => (changed.has(c.id) ? { ...c, ...changed.get(c.id) } : c));

/** Where a picked run starts and ends now, end panels included: from the wall's left corner. */
export function runSpan(p: Project, ids: string[]): { from: number; to: number } {
  const { items } = run(p, ids);
  return { from: items[0]?.l ?? 0, to: items[items.length - 1]?.r ?? 0 };
}

export type VAlign = 'top' | 'bottom' | 'center';
/** Line up tops, bottoms or centers with the reference cabinet, by moving them up or down (no resizing). */
export function alignVertical(p: Project, ids: string[], how: VAlign, refId: string): ArrangeResult {
  const ref = p.cabinets.find((c) => c.id === refId);
  if (!ref) return fail(p, 'Pick the cabinet to line the others up with.');
  const at = how === 'top' ? ref.elevation + ref.height : how === 'bottom' ? ref.elevation : ref.elevation + ref.height / 2;
  const changed = new Map<string, Partial<Cabinet>>();
  const problems: string[] = [];
  for (const c of p.cabinets.filter((x) => ids.includes(x.id) && x.id !== refId)) {
    const elevation = r16(how === 'top' ? at - c.height : how === 'bottom' ? at : at - c.height / 2);
    if (elevation < 0) problems.push(`${c.name} would go ${fmt(-elevation)} below the floor.`);
    else changed.set(c.id, { elevation });
  }
  return problems.length ? fail(p, ...problems) : done(p, replace(p, changed));
}

/** Line up fronts or backs with the reference cabinet (standing off the wall where it has to). */
export function alignDepth(p: Project, ids: string[], how: 'front' | 'back', refId: string): ArrangeResult {
  const ref = p.cabinets.find((c) => c.id === refId);
  if (!ref) return fail(p, 'Pick the cabinet to line the others up with.');
  const { wall } = run(p, ids);
  if (!wall) return fail(p, 'Fronts and backs line up along one wall: pick cabinets on the same wall.');
  if (p.cabinets.some((c) => ids.includes(c.id) && c.island)) return fail(p, 'Islands aren’t lined up to a wall: take them out of the pick.');
  const front = (ref.wallInset ?? 0) + ref.depth;
  const changed = new Map<string, Partial<Cabinet>>();
  const problems: string[] = [];
  for (const c of p.cabinets.filter((x) => ids.includes(x.id) && x.id !== refId)) {
    const inset = r16(how === 'back' ? ref.wallInset ?? 0 : front - c.depth);
    if (inset < 0) problems.push(`${c.name} is ${fmt(-inset)} deeper than the front it would line up with; it can’t go into the wall.`);
    else changed.set(c.id, { wallInset: inset || undefined });
  }
  return problems.length ? fail(p, ...problems) : done(p, replace(p, changed));
}

/** Equal gaps between them, the outside two left where they are. */
export function equalGaps(p: Project, ids: string[]): ArrangeResult {
  const { wall, items } = run(p, ids);
  if (!wall) return fail(p, 'Spacing works along one wall: pick cabinets on the same wall.');
  if (items.length < 3) return fail(p, 'Pick at least three cabinets to space evenly.');
  const inner = items.reduce((t, x) => t + (x.r - x.l), 0);
  const span = items[items.length - 1].r - items[0].l;
  const gap = (span - inner) / (items.length - 1);
  if (gap < -1 / 64) return fail(p, `They’re ${fmt(-gap * (items.length - 1))} too wide for the space between the outside two.`);
  const changed = new Map<string, Partial<Cabinet>>();
  let x = items[0].r;
  for (const it of items.slice(1, -1)) { const l = x + gap; changed.set(it.c.id, { offset: r16(l + it.left) }); x = l + (it.r - it.l); }
  return done(p, replace(p, changed));
}

/** Pushed together, no gaps, from the leftmost one. */
export function pack(p: Project, ids: string[]): ArrangeResult {
  const { wall, items } = run(p, ids);
  if (!wall) return fail(p, 'Packing works along one wall: pick cabinets on the same wall.');
  const changed = new Map<string, Partial<Cabinet>>();
  let x = items[0]?.r ?? 0;
  for (const it of items.slice(1)) { changed.set(it.c.id, { offset: r16(x + it.left) }); x += it.r - it.l; }
  return done(p, replace(p, changed));
}

/**
 * Fit the cabinets between two fixed ends, packed with no gaps: locked widths stay, the others share
 * what's left, equally or in proportion to the widths they have now. Fails (changing nothing) when the
 * locked ones don't leave room, or a cabinet would come out under the narrowest the shop makes.
 * Without ends, the run fits where it is now (its outside edges).
 */
export function fitRun(p: Project, ids: string[], how: 'equal' | 'proportional', ends?: { from: number; to: number }): ArrangeResult {
  const { wall, items } = run(p, ids);
  if (!wall) return fail(p, 'A run fits along one wall: pick cabinets on the same wall.');
  if (!items.length) return fail(p, 'Pick the cabinets in the run.');
  const from = ends?.from ?? items[0].l, to = ends?.to ?? items[items.length - 1].r;
  const flex = items.filter((x) => !isLocked(x.c, 'width'));
  if (!flex.length) return fail(p, 'Every cabinet picked has its width locked: unlock one to fit the run.');
  const fixed = items.reduce((t, x) => t + (x.left + x.right) + (isLocked(x.c, 'width') ? x.c.width : 0), 0);
  const room = to - from - fixed;
  const now = flex.reduce((t, x) => t + x.c.width, 0);
  const want = flex.map((x) => (how === 'equal' ? room / flex.length : (room * x.c.width) / now));
  const small = flex.filter((_, i) => want[i] < MIN_WIDTH);
  if (room <= 0 || small.length) return fail(p, room <= 0 ? `The locked widths and end panels take ${fmt(fixed)}, more than the ${fmt(to - from)} there is.` : `${small.map((x) => x.c.name).join(', ')} would come out under ${fmt(MIN_WIDTH)} wide.`);
  // In sixteenths, the last flexible cabinet taking what rounding leaves so the run adds up exactly
  const widths = want.map(r16);
  widths[widths.length - 1] = r16(room - widths.slice(0, -1).reduce((t, w) => t + w, 0));
  const changed = new Map<string, Partial<Cabinet>>();
  let x = from, k = 0;
  for (const it of items) {
    const w = isLocked(it.c, 'width') ? it.c.width : widths[k++];
    changed.set(it.c.id, { offset: r16(x + it.left), width: w });
    x += it.left + w + it.right;
  }
  return done(p, replace(p, changed));
}

/**
 * Rows lined up with the reference cabinet's: rails and drawer fronts at the same heights across
 * cabinets side by side. Each cabinet must be the same height and have as many rows; locked rows keep
 * their heights (and then the cabinet is left as it was, said so).
 */
export function matchRows(p: Project, ids: string[], refId: string): ArrangeResult {
  const ref = p.cabinets.find((c) => c.id === refId);
  if (!ref) return fail(p, 'Pick the cabinet whose rows the others follow.');
  const heights = layoutRows(ref, p.settings).rows.map((r) => r.height);
  const changed = new Map<string, Partial<Cabinet>>();
  const problems: string[] = [];
  for (const c of p.cabinets.filter((x) => ids.includes(x.id) && x.id !== refId)) {
    if (c.rows.length !== ref.rows.length) { problems.push(`${c.name} has ${c.rows.length} rows, ${ref.name} has ${ref.rows.length}.`); continue; }
    if (Math.abs(c.height - ref.height) > 1 / 64 || Math.abs(c.elevation - ref.elevation) > 1 / 64) { problems.push(`${c.name} isn’t the same height and elevation as ${ref.name}, so its rails can’t line up.`); continue; }
    const locked = c.rows.filter((r, i) => r.locked && Math.abs((r.height ?? layoutRows(c, p.settings).rows[i].height) - heights[i]) > 1 / 64);
    if (locked.length) { problems.push(`${c.name} has ${locked.length === 1 ? 'a locked row' : 'locked rows'} at another height.`); continue; }
    // The bottom row follows on its own (auto), so the rows always add up to the cabinet
    changed.set(c.id, { rows: c.rows.map((r, i) => ({ ...r, height: i === c.rows.length - 1 ? null : heights[i] })) });
  }
  return problems.length ? fail(p, ...problems) : done(p, replace(p, changed));
}
