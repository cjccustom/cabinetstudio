// Assemblies: several cabinets saved together as one reusable piece (a bookcase wall with pilasters, a
// mudroom bench with lockers, a fireplace built-in, a closet), with rules for how it changes width.
// The cabinets stand in columns (an upper over a base is one column); each column is fixed (pilasters,
// a mantel, a drawer tower) or flexible, with an optional minimum and maximum; flexible columns in the
// same equal-width group stay the same width; a symmetric assembly mirrors its widths left to right.
// Resizing keeps the fixed columns and the spaces between columns, shares the rest among the flexible
// ones in proportion to their saved widths, and refuses (saying why) rather than break a rule.
//
// Saved in the shop's "My cabinets" library as an entry with `assembly` (and, for older copies of the
// app, `cab`: its first cabinet). Placed in a job, the cabinets carry `asm` (the placement and the
// cabinet's part) and the job keeps the rules in `assemblies`, so the placed assembly can be resized.
import type { Cabinet, Project, WallId } from './types';
import { nextName, uid } from './defaults';
import { fmt } from '../units';

export interface AssemblyColumn {
  rule: 'fixed' | 'flex';
  min?: number; max?: number;
  /** Flexible columns with the same group stay the same width. */
  group?: string;
}
export interface Assembly {
  id: string;
  name: string;
  /** The cabinets, offsets measured from the assembly's left end; elevation as placed. */
  cabs: Cabinet[];
  /** Left to right; each cabinet's column is `asmCol` on its saved copy. */
  columns: AssemblyColumn[];
  /** Widths mirror left to right (the first column matches the last, and so on). */
  symmetric?: boolean;
  /** Overall width as saved. */
  width: number;
}
/** On a placed cabinet: which placed assembly it belongs to, and its column. */
export interface AsmTag { inst: string; col: number }

const r16 = (v: number) => Math.round(v * 16) / 16;
export const MIN_COLUMN = 6;

/** The columns of a set of cabinets: cabinets standing over the same span share one. Left to right. */
export function columnsOf(cabs: Cabinet[]): { from: number; to: number; ids: string[] }[] {
  const cols: { from: number; to: number; ids: string[] }[] = [];
  for (const c of [...cabs].sort((a, b) => a.offset - b.offset)) {
    const hit = cols.find((k) => Math.abs(k.from - c.offset) < 1 / 32 && Math.abs(k.to - (c.offset + c.width)) < 1 / 32);
    if (hit) hit.ids.push(c.id); else cols.push({ from: c.offset, to: c.offset + c.width, ids: [c.id] });
  }
  return cols.sort((a, b) => a.from - b.from);
}

/**
 * Picked cabinets as an assembly, with rules to start from: pilasters and mantels fixed, everything
 * else flexible; columns of the same kind and width an equal-width group; symmetric when the widths
 * read the same both ways. The cabinets must be on one wall and stand side by side, not overlapping.
 */
export function makeAssembly(cabs: Cabinet[], name: string): { assembly?: Assembly; problem?: string } {
  if (cabs.length < 2) return { problem: 'Pick two or more cabinets to save as an assembly.' };
  if (new Set(cabs.map((c) => c.wall)).size > 1) return { problem: 'An assembly is cabinets on one wall: pick them from one wall.' };
  const cols = columnsOf(cabs);
  for (let i = 1; i < cols.length; i++) if (cols[i].from < cols[i - 1].to - 1 / 32) return { problem: 'Some of the cabinets overlap side to side without standing in the same span; line them up first.' };
  const left = cols[0].from;
  const byId = new Map(cabs.map((c) => [c.id, c]));
  const kindOf = (k: (typeof cols)[number]) => byId.get(k.ids[0])!.kind;
  const columns: AssemblyColumn[] = cols.map((k) => {
    const kind = kindOf(k);
    const fixed = kind === 'pilaster' || kind === 'mantel';
    return fixed ? { rule: 'fixed' } : { rule: 'flex', min: MIN_COLUMN, group: `${kind} ${fmt(k.to - k.from)}` };
  });
  // A group of one is no group
  for (const c of columns) if (c.group && columns.filter((x) => x.group === c.group).length < 2) delete c.group;
  const widths = cols.map((k) => r16(k.to - k.from));
  const symmetric = widths.length > 1 && widths.every((w, i) => Math.abs(w - widths[widths.length - 1 - i]) < 1 / 32);
  const saved = cabs.map((c) => ({ ...structuredClone(c), offset: r16(c.offset - left), asm: undefined, asmCol: cols.findIndex((k) => k.ids.includes(c.id)) }));
  return { assembly: { id: uid('asm'), name: name.trim() || 'Assembly', cabs: saved, columns, symmetric, width: r16(cols[cols.length - 1].to - left) } };
}

/** The saved widths of each column and the spaces between them. */
function layoutOf(a: Assembly) {
  const cols = columnsOf(a.cabs);
  return { cols, widths: cols.map((k) => k.to - k.from), gaps: cols.map((k, i) => (i ? k.from - cols[i - 1].to : 0)) };
}

/**
 * Column widths for an overall width: fixed columns as saved (or as locked on the cabinets), flexible
 * ones sharing the rest in proportion, equal groups and mirrored pairs kept equal, within each column's
 * minimum and maximum. Sixteenths, adding up exactly. A problem instead when the rules can't all hold.
 */
export function columnWidths(a: Assembly, width: number, lockedCols: Set<number> = new Set()): { widths?: number[]; problem?: string } {
  const { widths: saved, gaps } = layoutOf(a);
  const n = saved.length;
  const isFixed = (i: number) => a.columns[i]?.rule === 'fixed' || lockedCols.has(i);
  // Columns that must stay equal: same group, or mirrored pairs on a symmetric assembly
  const parent = saved.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (i: number, j: number) => { parent[find(i)] = find(j); };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (a.columns[i]?.group && a.columns[i].group === a.columns[j]?.group) join(i, j);
  if (a.symmetric) for (let i = 0; i < n / 2; i++) join(i, n - 1 - i);
  const fixedTotal = saved.reduce((t, w, i) => t + (isFixed(i) ? w : 0), 0) + gaps.reduce((t, g) => t + g, 0);
  const flex = saved.map((_, i) => i).filter((i) => !isFixed(i));
  // An equal set with a fixed member is held at that width
  const held = new Map<number, number>();
  for (let i = 0; i < n; i++) if (isFixed(i)) held.set(find(i), saved[i]);
  const target = width - fixedTotal;
  if (!flex.length) return Math.abs(target) < 1 / 32 ? { widths: saved.map(r16) } : { problem: `Every column is fixed: it stays ${fmt(a.width)} wide.` };
  // Each equal set shares one base width: the mean of its saved widths
  const baseOf = (i: number) => { const set = saved.map((_, j) => j).filter((j) => find(j) === find(i)); return set.reduce((t, j) => t + saved[j], 0) / set.length; };
  const lo = (i: number) => Math.max(a.columns[i]?.min ?? MIN_COLUMN, ...saved.map((_, j) => j).filter((j) => find(j) === find(i)).map((j) => a.columns[j]?.min ?? MIN_COLUMN));
  const hi = (i: number) => Math.min(a.columns[i]?.max ?? Infinity, ...saved.map((_, j) => j).filter((j) => find(j) === find(i)).map((j) => a.columns[j]?.max ?? Infinity));
  const at = (s: number) => flex.map((i) => (held.has(find(i)) ? held.get(find(i))! : Math.min(hi(i), Math.max(lo(i), s * baseOf(i)))));
  const sum = (s: number) => at(s).reduce((t, w) => t + w, 0);
  if (sum(0) > target + 1 / 32) return { problem: `${fmt(width)} is too narrow: the fixed columns and the flexible ones at their narrowest need ${fmt(fixedTotal + sum(0))}.` };
  if (sum(1e6) < target - 1 / 32) return { problem: `${fmt(width)} is too wide: the flexible columns at their widest reach ${fmt(fixedTotal + sum(1e6))}.` };
  let a0 = 0, b0 = 1e6;
  for (let k = 0; k < 200; k++) { const m = (a0 + b0) / 2; if (sum(m) < target) a0 = m; else b0 = m; }
  const flexW = at(b0).map(r16);
  // What rounding leaves goes to a flexible column outside any equal set (else the middle one), so the total is exact
  const free = flex.map((i, k) => ({ i, k })).filter(({ i }) => saved.map((_, j) => j).filter((j) => find(j) === find(i)).length === 1 && !held.has(find(i)));
  const pick = free.length ? free[Math.floor(free.length / 2)] : { i: flex[Math.floor(flex.length / 2)], k: Math.floor(flex.length / 2) };
  flexW[pick.k] = r16(flexW[pick.k] + target - flexW.reduce((t, w) => t + w, 0));
  const out = saved.map((w, i) => (isFixed(i) ? r16(w) : flexW[flex.indexOf(i)]));
  return { widths: out };
}

/** The assembly's cabinets at an overall width, offsets from its left end. */
export function resized(a: Assembly, width: number, lockedCols?: Set<number>): { cabs?: Cabinet[]; problem?: string } {
  const r = columnWidths(a, width, lockedCols);
  if (!r.widths) return { problem: r.problem };
  const { cols, gaps } = layoutOf(a);
  const starts: number[] = [];
  let x = 0;
  r.widths.forEach((w, i) => { x += gaps[i]; starts.push(r16(x)); x += w; });
  const colOf = (c: Cabinet) => cols.findIndex((k) => k.ids.includes(c.id));
  return { cabs: a.cabs.map((c) => { const i = colOf(c); return { ...c, offset: starts[i], width: r.widths![i] }; }) };
}

/**
 * Put an assembly into a job: new ids and names for every cabinet (and their rows), on a wall at an
 * offset, at an overall width (its saved width unless given). The job keeps the rules so it can be
 * resized later.
 */
export function placeAssembly(p: Project, a: Assembly, wall: WallId, at: number, width = a.width): { project?: Project; ids?: string[]; problem?: string } {
  const r = resized(a, width);
  if (!r.cabs) return { problem: r.problem };
  const inst = uid('asmi');
  const cabinets = [...p.cabinets];
  const ids: string[] = [];
  const idMap = new Map<string, string>();
  for (const c of r.cabs) {
    const id = uid('cab');
    idMap.set(c.id, id);
    const { asmCol, ...rest } = c as Cabinet & { asmCol?: number };
    const placed: Cabinet = { ...structuredClone(rest), id, name: nextName(c.kind, cabinets), wall, offset: r16(at + c.offset), rows: c.rows.map((row) => ({ ...structuredClone(row), id: uid('row') })), asm: { inst, col: asmCol ?? 0 } };
    cabinets.push(placed);
    ids.push(id);
  }
  // The placed copy of the rules, its cabinets keyed by their new ids
  const def: Assembly = { ...a, id: inst, cabs: r.cabs.map((c) => ({ ...c, id: idMap.get(c.id)! })), width };
  return { project: { ...p, cabinets, assemblies: { ...p.assemblies, [inst]: def } }, ids };
}

/**
 * A placed assembly at a new overall width, its left end where it is: only the widths and offsets of
 * its cabinets change. Cabinets with their width locked keep it (their column counts as fixed).
 */
export function resizePlaced(p: Project, inst: string, width: number): { project?: Project; problem?: string } {
  const def = p.assemblies?.[inst];
  const mine = p.cabinets.filter((c) => c.asm?.inst === inst);
  if (!def || !mine.length) return { problem: 'That assembly isn’t in this job any more.' };
  // The rules with the cabinets as they are now (their own edits kept), columns from the saved layout
  const left = Math.min(...mine.map((c) => c.offset));
  const now: Assembly = { ...def, cabs: def.cabs.filter((d) => mine.some((c) => c.id === d.id)).map((d) => { const c = mine.find((x) => x.id === d.id)!; return { ...c, offset: r16(c.offset - left), asmCol: c.asm!.col } as Cabinet; }) };
  const locked = new Set(mine.filter((c) => c.locks?.width).map((c) => c.asm!.col));
  const r = resized(now, width, locked);
  if (!r.cabs) return { problem: r.problem };
  const by = new Map(r.cabs.map((c) => [c.id, c]));
  return { project: { ...p, cabinets: p.cabinets.map((c) => (by.has(c.id) ? { ...c, offset: r16(left + by.get(c.id)!.offset), width: by.get(c.id)!.width } : c)), assemblies: { ...p.assemblies, [inst]: { ...def, width } } } };
}

/** A placed assembly's overall width now. */
export function placedWidth(p: Project, inst: string): number {
  const mine = p.cabinets.filter((c) => c.asm?.inst === inst);
  return mine.length ? r16(Math.max(...mine.map((c) => c.offset + c.width)) - Math.min(...mine.map((c) => c.offset))) : 0;
}
