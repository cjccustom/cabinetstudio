// Shop identifiers (independent review, 2026-12-28): every cabinet gets a code derived from its
// internal id, never from its editable name, so renaming or copying a cabinet can't make two
// cabinets read alike in the shop. Parts are that code and their parts-list number in the revision
// the set was made from.
import type { Cabinet, Project } from './types';

const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** FNV-1a over the id, written in an alphabet without 0/O or 1/I. */
function hash(s: string, len: number): string {
  let h = 0x811c9dc5, out = '';
  for (let round = 0; out.length < len; round++) {
    for (const ch of s + round) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    let x = h;
    for (let i = 0; i < 6 && out.length < len; i++) { out += ALPHA[x & 31]; x >>>= 5; }
  }
  return out;
}

export interface ShopId {
  /** Stable code from the internal id: C-7F3A. */
  code: string;
  /** What the shop reads: the name, with the code added when another cabinet has the same name. */
  tag: string;
}

/** Every cabinet's shop id; codes lengthen only if two would collide. */
export function shopIds(p: Project, cabs: Cabinet[] = p.cabinets): Map<string, ShopId> {
  let len = 4;
  let codes = cabs.map((c) => hash(c.id, len));
  while (new Set(codes).size < codes.length && len < 12) { len++; codes = cabs.map((c) => hash(c.id, len)); }
  const names = new Map<string, number>();
  for (const c of cabs) names.set(c.name, (names.get(c.name) ?? 0) + 1);
  return new Map(cabs.map((c, i) => [c.id, { code: `C-${codes[i]}`, tag: (names.get(c.name) ?? 0) > 1 || !c.name ? `${c.name || '?'}·${codes[i]}` : c.name }]));
}

/** Names used by more than one cabinet: the shop can't tell them apart by name. */
export const duplicateNames = (p: Project) => {
  const n = new Map<string, number>();
  for (const c of p.cabinets) n.set(c.name, (n.get(c.name) ?? 0) + 1);
  return [...n].filter(([, k]) => k > 1).map(([name]) => name);
};
