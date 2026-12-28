// Manufacturing families: which cabinets can share a drawing (owner, 2026-12-28).
//
//   A  completely identical cabinets: one drawing, a quantity and the cabinet IDs.
//   B  the same construction with different dimensions or handing: one common drawing beside a
//      dimension and exception schedule.
//   C  different construction or machining: a family of its own.
//
// Cabinets are compared by what the builder makes from them (every part's name, role, material,
// size, notes and position, the hardware and the settings in effect), never by how they look.
// Sizes are compared exactly (to 1/10000"), so a 1/32" difference always separates two cabinets.
import type { Cabinet, Part, Project, ShopSettings } from './types';
import { buildParts, eff } from './parts';
import { resolveEnds } from './layout';
import { cabinetSwings } from './doorSwing';
import { doorHinges, slideLines } from './mounting';
import { fmt as fmtShort } from '../units';

/** Parts one cabinet carries for the whole run (the toe-kick ladder, a run-long top or sub-crown) and
 *  installation trim: listed with the run, not part of what makes a case. */
export const runPart = (x: Part) => x.role === 'toekick' || x.role === 'woodTop' || x.role === 'counter' || x.role === 'paintTop' || x.role === 'trim'
  || (x.role === 'nailer' && /^Toe kick base/.test(x.name));

const r4 = (v: number) => Math.round(v * 10000) / 10000;
/** Notes without their numbers: "2 1/8" stile for this cabinet" and "2 1/2" stile…" say the same thing. */
const words = (s: string | undefined) => (s ?? '').replace(/[\d/.\-×x"°]+/g, '#').replace(/\s+/g, ' ').trim();
/** Face-frame pieces are one kind of piece whatever their width: an extended (scribe) stile is still a stile. */
const kindName = (x: Part) => (x.role === 'stile' || x.role === 'rail' ? x.role : x.name);

export interface CabinetFacts {
  cabinet: Cabinet;
  parts: Part[];
  /** Stile widths left to right as they show on the face frame. */
  stiles: number[];
  restrictors: string[];
  /** Hinge edge of each door, from the hinge model, in builder order. */
  hand: ('left' | 'right')[];
  /** Exact identity: everything, sizes and positions included. */
  exact: string;
  /** The same with every part mirrored left to right. */
  mirrored: string;
  /** Construction only: which parts, of what, joined how; no sizes. */
  construction: string;
}

function settingsKey(s: ShopSettings): string {
  // Every setting in effect for the cabinet: material, door style, hinges, joinery
  const rest = s as unknown as Record<string, unknown>;
  return JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]]));
}

export function cabinetFacts(p: Project, c: Cabinet): CabinetFacts {
  const s = eff(c, p.settings);
  const parts = buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c)).filter((x) => !runPart(x));
  const W = c.width;
  const part = (x: Part, mirror: boolean) => JSON.stringify([
    x.name, x.role, x.material, x.sheet ?? '', x.species ?? '', x.look ?? '', r4(x.thickness), r4(x.width), r4(x.length), x.note ?? '', x.banded ?? null, x.cut,
    x.order ? [x.order.item, r4(x.order.w), r4(x.order.h), r4(x.order.d ?? 0), x.order.spec, x.order.rail ?? null, x.order.stile ?? null] : null,
    (x.boxes ?? []).map((b) => [r4(mirror ? W - b.min[0] - b.size[0] : b.min[0]), r4(b.min[1]), r4(b.min[2]), r4(b.size[0]), r4(b.size[1]), r4(b.size[2])]).map((b) => JSON.stringify(b)).sort(),
  ]);
  const swings = cabinetSwings(p, c);
  const restrictors = swings.filter((d) => d.fix === 'restrictor').map((d) => d.label);
  const hw = (mirror: boolean) => swings.map((d) => [d.fix, mirror ? d.label.replace(/left|right/g, (m) => (m === 'left' ? 'right' : 'left')) : d.label, d.stop]).sort();
  const head = [c.kind, r4(c.width), r4(c.height), r4(c.depth), settingsKey(s)];
  // Mounting and handing, from the hinge and slide model (not from the drawing): which edge each
  // door hinges on, the cup heights, where the slides sit and the blocking behind them
  const hinges = doorHinges(p, c, buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c)));
  const mount = (mirror: boolean) => [
    hinges.map((h) => JSON.stringify([h.name, mirror ? (h.edge === 'left' ? 'right' : 'left') : h.edge, r4(mirror ? W - h.x : h.x), r4(h.y0), r4(h.y1), h.ys.map(r4)])).sort(),
    slideLines(p, c).map(r4),
  ];
  const hand = hinges.map((h) => h.edge);
  const exact = JSON.stringify([head, parts.map((x) => part(x, false)).sort(), hw(false), mount(false)]);
  const mirrored = JSON.stringify([head, parts.map((x) => part(x, true)).sort(), hw(true), mount(true)]);
  const construction = JSON.stringify([c.kind, settingsKey(s), parts.map((x) => JSON.stringify([kindName(x), x.role, x.material, x.sheet ?? '', x.species ?? '', x.look ?? '', r4(x.thickness), x.role === 'stile' || x.role === 'rail' ? '' : words(x.note), x.banded ?? null, x.cut, x.order ? [x.order.item, words(x.order.spec)] : null])).sort()]);
  const stiles = parts.filter((x) => x.role === 'stile').sort((a, b) => (a.boxes?.[0]?.min[0] ?? 0) - (b.boxes?.[0]?.min[0] ?? 0)).map((x) => x.width);
  return { cabinet: c, parts, stiles, restrictors, hand, exact, mirrored, construction };
}

export interface Variant {
  /** Cabinet ids (and names) that are completely identical. */
  ids: string[];
  names: string[];
  facts: CabinetFacts;
  /** Set when this variant is the mirror image of another one in its family. */
  mirrorOf?: string[];
}

export interface Exception {
  /** What differs from the family's typical variant. */
  what: 'width' | 'height' | 'depth' | 'stiles' | 'mirror' | 'handing' | 'part' | 'hardware';
  text: string;
  /** Signed difference in inches, for the size rows. */
  delta?: number;
}

export interface Family {
  /** "F-B", "F-W", "F-T"…, with a number when a kind has more than one family. */
  key: string;
  kind: Cabinet['kind'];
  variants: Variant[];
  /** The variant the others are compared with: the one with the most cabinets, then the first along the wall. */
  typical: Variant;
  /** A when every cabinet is identical, B when sizes or handing vary; C is a separate family. */
  category: 'A' | 'B';
}

const LETTER: Record<string, string> = { base: 'B', wall: 'W', tall: 'T' };
const nameOf = (c: Cabinet) => c.name || c.id;

/** Cabinets along the run in the order they are read: base first, then by kind and offset. */
const order = (a: Cabinet, b: Cabinet) => a.kind.localeCompare(b.kind) || a.wall.localeCompare(b.wall) || a.offset - b.offset;

export function exceptionsOf(v: Variant, typical: Variant): Exception[] {
  if (v === typical) return [];
  const out: Exception[] = [];
  const a = v.facts.cabinet, t = typical.facts.cabinet;
  const size = (what: 'width' | 'height' | 'depth', d: number) => {
    if (Math.abs(d) < 1e-4) return;
    out.push({ what, delta: d, text: `${d > 0 ? '+' : '−'}${fmtShort(Math.abs(d))} ${what === 'width' ? (d > 0 ? 'WIDER' : 'NARROWER') : what === 'height' ? (d > 0 ? 'TALLER' : 'SHORTER') : d > 0 ? 'DEEPER' : 'SHALLOWER'}` });
  };
  size('width', a.width - t.width); size('height', a.height - t.height); size('depth', a.depth - t.depth);
  if (v.facts.stiles.join() !== typical.facts.stiles.join()) out.push({ what: 'stiles', text: `stiles ${v.facts.stiles.map((x) => fmtShort(x)).join(' / ')}` });
  if (v.mirrorOf) out.push({ what: 'mirror', text: `mirror of ${v.mirrorOf.join(', ')}` });
  if (v.facts.hand.join() !== typical.facts.hand.join()) out.push({ what: 'handing', text: `HINGED ${v.facts.hand.map((h) => h.toUpperCase()).join(' / ')}` });
  if (v.facts.restrictors.join() !== typical.facts.restrictors.join() && v.facts.restrictors.length) out.push({ what: 'hardware', text: `restrictor: ${v.facts.restrictors.join(', ')}` });
  // Parts whose size differs, by name: what the shop has to cut differently
  const sizes = (f: CabinetFacts) => {
    const m = new Map<string, string[]>();
    for (const x of f.parts) m.set(kindName(x), [...(m.get(kindName(x)) ?? []), `${r4(x.thickness)}×${r4(x.width)}×${r4(x.length)}`].sort());
    return m;
  };
  const mv = sizes(v.facts), mt = sizes(typical.facts);
  const diff = [...mv.keys()].filter((k) => (mv.get(k) ?? []).join() !== (mt.get(k) ?? []).join());
  if (diff.length) out.push({ what: 'part', text: `different: ${diff.join(', ')}` });
  return out;
}

/** The job's manufacturing families, cabinets in run order inside each. */
export function cabinetFamilies(p: Project): Family[] {
  const facts = [...p.cabinets].sort(order).map((c) => cabinetFacts(p, c));
  const byConstruction = new Map<string, CabinetFacts[]>();
  for (const f of facts) byConstruction.set(f.construction, [...(byConstruction.get(f.construction) ?? []), f]);
  const count = new Map<string, number>();
  const fams: Family[] = [];
  for (const group of byConstruction.values()) {
    const variants: Variant[] = [];
    for (const f of group) {
      const v = variants.find((x) => x.facts.exact === f.exact);
      if (v) { v.ids.push(f.cabinet.id); v.names.push(nameOf(f.cabinet)); } else variants.push({ ids: [f.cabinet.id], names: [nameOf(f.cabinet)], facts: f });
    }
    for (const v of variants) {
      const m = variants.filter((x) => x !== v && x.facts.exact === v.facts.mirrored);
      if (m.length) v.mirrorOf = m.flatMap((x) => x.names);
    }
    const typical = variants.reduce((best, v) => (v.ids.length > best.ids.length ? v : best), variants[0]);
    const kind = group[0].cabinet.kind;
    const n = (count.get(kind) ?? 0) + 1; count.set(kind, n);
    fams.push({ key: `F-${LETTER[kind] ?? kind[0].toUpperCase()}`, kind, variants, typical, category: variants.length === 1 ? 'A' : 'B' });
  }
  // Number the keys only where a kind has more than one family
  for (const [kind, n] of count) if (n > 1) fams.filter((f) => f.kind === kind).forEach((f, i) => { f.key += String(i + 1); });
  return fams;
}

/** Where one cabinet sits: its family, its variant and what differs from the typical one. */
export function familyOf(fams: Family[], id: string): { family: Family; variant: Variant; exceptions: Exception[] } | null {
  for (const family of fams) for (const variant of family.variants) if (variant.ids.includes(id)) return { family, variant, exceptions: exceptionsOf(variant, family.typical) };
  return null;
}
