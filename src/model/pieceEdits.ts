// Changes made by hand to a furniture piece after the builder lays it out: any part moved, resized,
// profiled on its edges, hidden, or added. The piece's parts are generated from its settings, then
// these are applied on top, so changing a setting later keeps the hand changes where they still fit.
//
// A part's edits are keyed by its name (every one of a set, like all four legs) or name#index (just one).
import type { EdgeCutKind } from './customParts';
import type { TableBox, TablePart, TableRole } from './tableParts';

/** Which of a box's edges a profile runs along, seen from above: x- left end, x+ right end, z- back, z+ front. */
export interface EdgeSides { xn: boolean; xp: boolean; zn: boolean; zp: boolean }
export interface ProfileCut { kind: EdgeCutKind; size: number; sides: EdgeSides }
/** Profiles on a part: around its top face, its bottom face, and down its vertical corners. */
export interface BoxProfile { top?: ProfileCut; bottom?: ProfileCut; corners?: { kind: 'roundover' | 'chamfer'; size: number } }

export interface PartEdit {
  /** Move, in inches: x left/right, y up/down, z back/front. */
  move?: [number, number, number];
  /** New size along x, y, z (unset keeps the generated size). */
  size?: [number | null, number | null, number | null];
  hidden?: boolean;
  profile?: BoxProfile;
  note?: string;
}

/** A part added by hand: a block, panel or round post, or a part drawn in the part builder. */
export interface AddedPart {
  id: string;
  name: string;
  kind: 'block' | 'round' | 'part';
  /** Size along x, y, z, and where its low corner sits (piece coordinates). */
  size: [number, number, number];
  at: [number, number, number];
  /** Part builder part: its id and a copy, standing upright, turned a quarter turn if asked. */
  part?: import('./customParts').CustomPart;
  turned?: boolean;
  hoursEach: number;
  /** Copies in a row: how many in all, and the step from one to the next (inches along x, y, z). */
  repeat?: { count: number; step: [number, number, number] };
  /** A mirrored copy across the piece's center: left–right (x) or front–back (z). Each copy is mirrored too. */
  mirror?: 'x' | 'z';
  profile?: BoxProfile;
  note?: string;
}

export interface PieceEdits { edits?: Record<string, PartEdit>; added?: AddedPart[] }

const ALL: EdgeSides = { xn: true, xp: true, zn: true, zp: true };
export const allSides = (): EdgeSides => ({ ...ALL });

/** The key for one box of a part, and for the whole set. */
export const boxKey = (part: { name: string; boxIndex?: number[] }, j: number) => `${part.name}#${part.boxIndex?.[j] ?? j}`;

/** Resize a box: x and z about its center; y from the floor if it stands on it, else from its top. */
function resize(b: TableBox, size: [number | null, number | null, number | null]): TableBox {
  const [sx, sy, sz] = b.size;
  const nx = size[0] ?? sx, ny = size[1] ?? sy, nz = size[2] ?? sz;
  const onFloor = b.min[1] < 0.01;
  return {
    ...b,
    min: [b.min[0] + (sx - nx) / 2, onFloor ? b.min[1] : b.min[1] + sy - ny, b.min[2] + (sz - nz) / 2],
    size: [nx, ny, nz],
  };
}

/** The part's finished length, width and thickness follow its boxes' new sizes, in the same order as before. */
function remeasure(part: TablePart, before: TableBox, after: TableBox): Pick<TablePart, 'length' | 'width' | 'thick'> {
  const dims = [part.length, part.width, part.thick];
  const axis = (v: number) => before.size.findIndex((s) => Math.abs(s - v) < 0.02);
  const used = new Set<number>();
  const pick = (v: number) => { let i = axis(v); if (used.has(i)) i = before.size.findIndex((s, k) => !used.has(k) && Math.abs(s - v) < 0.02); if (i < 0) return v; used.add(i); return after.size[i]; };
  const [length, width, thick] = dims.map(pick);
  return { length, width, thick };
}

/** The piece's parts with the hand changes applied, and the added parts after them. */
export function applyEdits(parts: TablePart[], pe: PieceEdits | undefined): TablePart[] {
  const edits = pe?.edits ?? {};
  const out: TablePart[] = [];
  for (const part of parts) {
    if (part.metal || !part.boxes.length) { out.push(part); continue; }
    const all = edits[part.name];
    const boxes: TableBox[] = [];
    const kept: number[] = [];
    const dims: Pick<TablePart, 'length' | 'width' | 'thick'>[] = [];
    part.boxes.forEach((b, j) => {
      const one = edits[boxKey(part, j)];
      if (all?.hidden || one?.hidden) return;
      let nb: TableBox = { ...b };
      for (const e of [all, one]) {
        if (!e) continue;
        if (e.size) nb = resize(nb, e.size);
        if (e.move) nb = { ...nb, min: [nb.min[0] + e.move[0], nb.min[1] + e.move[1], nb.min[2] + e.move[2]] };
        if (e.profile) nb = { ...nb, profile: { ...nb.profile, ...e.profile } };
      }
      boxes.push(nb);
      kept.push(part.boxIndex?.[j] ?? j);
      // Each piece measured from its own box, so one resized by hand isn't counted at its old size
      dims.push(remeasure(part, b, nb));
    });
    if (!boxes.length) continue;
    const note = [part.note, all?.note].filter(Boolean).join('; ');
    const indexed = part.boxIndex || kept.length < part.boxes.length;
    if (part.qty !== part.boxes.length) { out.push({ ...part, ...dims[0], boxes, ...(indexed ? { boxIndex: kept } : {}), ...(note ? { note } : {}) }); continue; }
    // Pieces that now differ in size are listed apart, each at its own size
    const groups = new Map<string, TablePart>();
    boxes.forEach((nb, k) => {
      const d = dims[k], key = [d.length, d.width, d.thick].map((v) => Math.round(v * 64)).join('x');
      const g = groups.get(key);
      if (g) { g.qty++; g.boxes.push(nb); g.boxIndex!.push(kept[k]); }
      else groups.set(key, { ...part, ...d, qty: 1, boxes: [nb], boxIndex: [kept[k]], ...(note ? { note } : {}) });
    });
    for (const g of groups.values()) out.push(groups.size === 1 && !indexed ? (({ boxIndex: _drop, ...rest }) => rest)(g) : g);
  }
  for (const a of pe?.added ?? []) {
    const role: TableRole = a.kind === 'round' ? 'post' : 'cleat';
    const sorted = [...a.size].sort((x, y) => y - x);
    const boxes = addedBoxes(a);
    out.push({ role, name: a.name, qty: boxes.length, length: sorted[0], width: sorted[1], thick: sorted[2], note: a.note ?? (a.kind === 'part' ? 'from the part builder' : 'added by hand'),
      boxes, ...(a.kind === 'round' ? { turned: true } : {}), added: a });
  }
  return out;
}

/** The hours the hand changes add: each added part, and each part given a routed profile. */
export function editHours(pe: PieceEdits | undefined): { label: string; hours: number }[] {
  const out: { label: string; hours: number }[] = [];
  for (const a of pe?.added ?? []) { const n = addedBoxes(a).length; if (a.hoursEach) out.push({ label: `${a.name} (added${n > 1 ? `, ${n} made` : ''})`, hours: a.hoursEach * n }); }
  const profiled = Object.entries(pe?.edits ?? {}).filter(([, e]) => e.profile && (e.profile.top || e.profile.bottom || e.profile.corners)).length + (pe?.added ?? []).filter((a) => a.profile).length;
  if (profiled) out.push({ label: `Routed edge profiles (${profiled} part${profiled > 1 ? 's' : ''} or sets)`, hours: 0.35 * profiled });
  return out;
}

/** An added part's boxes: the part, its copies in a row, and their mirror images across the piece's center. */
export function addedBoxes(a: AddedPart): TableBox[] {
  const n = Math.max(1, Math.min(60, Math.round(a.repeat?.count ?? 1)));
  const step = a.repeat?.step ?? [0, 0, 0];
  const row: TableBox[] = Array.from({ length: n }, (_, i) => ({ min: [a.at[0] + step[0] * i, a.at[1] + step[1] * i, a.at[2] + step[2] * i] as [number, number, number], size: a.size, ...(a.profile ? { profile: a.profile } : {}) }));
  if (!a.mirror) return row;
  const k = a.mirror === 'x' ? 0 : 2;
  return [...row, ...row.map((b) => { const min = [...b.min] as [number, number, number]; min[k] = -(b.min[k] + b.size[k]); return { ...b, min, mirror: true }; })];
}
