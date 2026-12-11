// The project outline (CS-654 W5): the job as a tree, for the Design screen's left panel.
//
//   [property ›] [floor ›] room › wall › cabinets, wall panels, doors and windows (in order along the wall)
//                          room › Islands › cabinets
//                          room › Room components › ceiling & coffers, lighting, rolling ladder, sections & details
//                          room › Reference scans › scans                  (only when a room has scans)
//
// Pure data, no React: the tree is built from the project and drawn by ui/Outline.tsx, and the unit checks in
// check:workspace build it from fictional inputs too. Properties, floors and reference scans are not in the
// project model yet; the levels are here so they can arrive without reworking the outline. A level shows only
// when it tells rooms apart (two floors, two properties); a one-house, one-floor job shows rooms at the top,
// as today. Inactive rooms are one row each (picking one switches to it), so a large job stays short.
import type { Cabinet, Opening, Project, WallId, WallPanel } from './types';
import { wallNames, wallOrder } from './layout';
import { activeRoomId, roomTabs } from './rooms';
import { placeOf } from './exchange';

export type OutlineKind = 'property' | 'floor' | 'room' | 'wall' | 'islands' | 'components' | 'scans' | 'cabinet' | 'panel' | 'opening' | 'element' | 'scan';
export type ElementKind = 'ceiling' | 'lights' | 'ladder' | 'details';

/** What a row stands for in the design: what picking it picks. */
export type OutlineRef =
  | { kind: 'cabinet' | 'panel' | 'opening'; id: string }
  | { kind: ElementKind }
  | { kind: 'room'; id: string; active: boolean }
  | { kind: 'wall'; wall: WallId }
  | { kind: 'scan'; id: string };

export interface OutlineNode {
  /** Stable across renders and sessions (kept open or shut by it); ≤ 40 characters of [a-z0-9:_-]. */
  key: string;
  kind: OutlineKind;
  label: string;
  /** A short second line: size, kind, count. */
  detail?: string;
  ref?: OutlineRef;
  children?: OutlineNode[];
}

/** A property or floor as the outline needs it: the opaque ID from the mobile exchange's location tuple
 *  (`propertyID` / `floorID`, docs/mobile/CONSULTATION-EXCHANGE-V1.md) and the name people read. Rows are
 *  grouped by the ID only; two floors with the same name stay apart, and a rename moves nothing. */
export interface OutlinePlace { id: string; name: string }

/** A room as the outline needs it; `property`, `floor` and `scans` are for later (none in the model yet). */
export interface OutlineRoom {
  id: string;
  name: string;
  active: boolean;
  cabinets: number;
  property?: OutlinePlace;
  floor?: OutlinePlace;
  scans?: { id: string; name: string }[];
}

const ins = (n: number) => `${Math.round(n * 100) / 100}"`;
/** FNV-1a, 32 bits, in base 36: a short, stable digest for row keys. */
const digest = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36).padStart(7, '0'); };
/** A row key (kept in preferences: up to 40 of a-z 0-9 : _ -). An id that already fits is used as it is;
 *  any other (capitals, spaces, long opaque IDs) keeps a readable start and adds a digest of the whole,
 *  so two ids that read alike once cleaned up, or share their first 40 characters, never share a key. */
export const k = (s: string) => {
  const clean = s.toLowerCase().replace(/[^a-z0-9:_-]+/g, '-');
  return clean === s && s.length <= 40 ? s : `${clean.slice(0, 32)}_${digest(s)}`;
};
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const cabinetKindLabel: Record<Cabinet['kind'], string> = { base: 'Base', wall: 'Wall', tall: 'Tall', pilaster: 'Pilaster', shelf: 'Floating shelf', mantel: 'Mantel' };
export const elementLabel: Record<ElementKind, string> = { ceiling: 'Ceiling & coffers', lights: 'Lighting', ladder: 'Rolling ladder', details: 'Sections & details' };

function cabinetNode(c: Cabinet): OutlineNode {
  return { key: k(`c:${c.id}`), kind: 'cabinet', label: c.name, detail: `${cabinetKindLabel[c.kind]} · ${ins(c.width)}`, ref: { kind: 'cabinet', id: c.id } };
}
function panelNode(w: WallPanel): OutlineNode {
  return { key: k(`p:${w.id}`), kind: 'panel', label: w.name, detail: `Wall panel · ${ins(w.width)}`, ref: { kind: 'panel', id: w.id } };
}
function openingNode(o: Opening): OutlineNode {
  const what = { door: 'Door', window: 'Window', cased: 'Cased opening', open: 'Opening' }[o.kind];
  return { key: k(`o:${o.id}`), kind: 'opening', label: o.name, detail: `${what} · ${ins(o.width)}`, ref: { kind: 'opening', id: o.id } };
}

/** The room on screen, opened up: walls, islands, components and scans. */
export function roomContents(p: Project, scans: OutlineRoom['scans'] = []): OutlineNode[] {
  const out: OutlineNode[] = [];
  for (const wall of wallOrder) {
    const along: [number, OutlineNode][] = [
      ...p.cabinets.filter((c) => !c.island && c.wall === wall).map((c): [number, OutlineNode] => [c.offset, cabinetNode(c)]),
      ...(p.panels ?? []).filter((w) => w.wall === wall).map((w): [number, OutlineNode] => [w.offset, panelNode(w)]),
      ...(p.openings ?? []).filter((o) => o.wall === wall).map((o): [number, OutlineNode] => [o.offset, openingNode(o)]),
    ];
    along.sort((a, b) => a[0] - b[0]);
    const cabs = along.filter(([, n]) => n.kind === 'cabinet').length;
    out.push({ key: `w:${wall}`, kind: 'wall', label: wallNames[wall], detail: along.length ? plural(cabs, 'cabinet') + (along.length > cabs ? ` · ${along.length - cabs} more` : '') : 'Empty', ref: { kind: 'wall', wall }, children: along.map(([, n]) => n) });
  }
  const islands = p.cabinets.filter((c) => c.island);
  if (islands.length) out.push({ key: 'islands', kind: 'islands', label: 'Islands', detail: plural(islands.length, 'cabinet'), children: [...islands].sort((a, b) => a.offset - b.offset).map(cabinetNode) });
  const parts: OutlineNode[] = [
    { key: 'e:ceiling', kind: 'element', label: elementLabel.ceiling, detail: p.ceiling?.on ? 'Coffered' : 'Flat', ref: { kind: 'ceiling' } },
    { key: 'e:lights', kind: 'element', label: elementLabel.lights, ref: { kind: 'lights' } },
    ...(p.ladder ? [{ key: 'e:ladder', kind: 'element' as const, label: elementLabel.ladder, ref: { kind: 'ladder' as const } }] : []),
    { key: 'e:details', kind: 'element', label: elementLabel.details, detail: p.details?.length ? plural(p.details.length, 'detail') : undefined, ref: { kind: 'details' } },
  ];
  out.push({ key: 'components', kind: 'components', label: 'Room components', children: parts });
  if (scans.length) out.push({ key: 'scans', kind: 'scans', label: 'Reference scans', detail: `${scans.length} · reference only`, children: scans.map((s) => ({ key: k(`s:${s.id}`), kind: 'scan', label: s.name, ref: { kind: 'scan', id: s.id } })) });
  return out;
}

/** Rooms (grouped by property and floor when those tell them apart), the active one opened up. */
export function outlineFromRooms(rooms: OutlineRoom[], active: (r: OutlineRoom) => OutlineNode[]): OutlineNode[] {
  const roomNode = (r: OutlineRoom): OutlineNode => ({
    key: k(`r:${r.id}`), kind: 'room', label: r.name, detail: plural(r.cabinets, 'cabinet') + (r.active ? '' : ' · open it'),
    ref: { kind: 'room', id: r.id, active: r.active }, children: r.active ? active(r) : undefined,
  });
  const levels: ['property' | 'floor', (r: OutlineRoom) => OutlinePlace | undefined][] = [['property', (r) => r.property], ['floor', (r) => r.floor]];
  const group = (list: OutlineRoom[], depth: number, prefix: string): OutlineNode[] => {
    if (depth >= levels.length) return list.map(roomNode);
    const [kind, of] = levels[depth];
    // Grouped by ID; the label is the name the first room in the group gives
    const ids = [...new Set(list.map((r) => of(r)?.id ?? ''))];
    if (ids.length < 2) return group(list, depth + 1, prefix);
    return ids.map((id) => {
      const inside = list.filter((r) => (of(r)?.id ?? '') === id);
      const name = inside.map((r) => of(r)?.name?.trim()).find(Boolean);
      const key = k(`${prefix}${kind[0]}:${id || 'none'}`);
      return { key, kind, label: id ? name || (kind === 'floor' ? 'Unnamed floor' : 'Unnamed property') : (kind === 'floor' ? 'No floor set' : 'No property set'),
        detail: plural(inside.length, 'room'), children: group(inside, depth + 1, `${prefix}${kind[0]}:${id || 'none'}/`) };
    });
  };
  return group(rooms, 0, '');
}

/** The outline of a project as it is now. */
export function buildOutline(p: Project): OutlineNode[] {
  const here = activeRoomId(p);
  const others = new Map((p.rooms ?? []).map((r) => [r.id, r]));
  const rooms: OutlineRoom[] = roomTabs(p).map((t) => ({ id: t.id, name: t.name, active: t.active, cabinets: t.active ? p.cabinets.length : others.get(t.id)?.cabinets?.length ?? 0, ...placeOf(p, t.id) }));
  if (!rooms.length) rooms.push({ id: here, name: p.roomName?.trim() || 'Room', active: true, cabinets: p.cabinets.length });
  return outlineFromRooms(rooms, () => roomContents(p));
}

/** Every node, depth first, with its depth and the keys of the rows above it. */
export function flatten(nodes: OutlineNode[], depth = 0, path: string[] = []): { node: OutlineNode; depth: number; path: string[] }[] {
  return nodes.flatMap((n) => [{ node: n, depth, path }, ...flatten(n.children ?? [], depth + 1, [...path, n.key])]);
}

/** Rows matching a search (label or detail, every word), with the rows above them so each sits in place. */
export function searchOutline(nodes: OutlineNode[], q: string): Set<string> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const keep = new Set<string>();
  if (!words.length) return keep;
  for (const { node, path } of flatten(nodes)) {
    const text = `${node.label} ${node.detail ?? ''} ${node.kind}`.toLowerCase();
    if (words.every((w) => text.includes(w))) { keep.add(node.key); path.forEach((x) => keep.add(x)); }
  }
  return keep;
}

/** The key of the row for a design item, and the rows above it (to open the way to it). */
export function pathTo(nodes: OutlineNode[], match: (r: OutlineRef) => boolean): { key: string; path: string[] } | null {
  for (const { node, path } of flatten(nodes)) if (node.ref && match(node.ref)) return { key: node.key, path };
  return null;
}
