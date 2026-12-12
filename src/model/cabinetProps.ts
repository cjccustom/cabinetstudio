// Every cabinet property that can be set on one cabinet or several at once, or copied from one cabinet
// to others, in one list: the construction section of the Inspector, the group panel and Match
// properties all read it, so they can't drift apart. A property is read and written as a patch on the
// one thing it covers (one shop-standard override, one field), so setting it never touches anything
// else on the cabinet. Shop-standard overrides read `undefined` when the cabinet follows the job.
import type { Cabinet, FaceRow, PanelMode, ShopSettings } from './types';
import { centerPanels, doorStyles, hingeTypes, outsideEdges, panelLabel, sideThicknesses, stileWidths, type HingeType } from './eagle';
import { fmt } from '../units';
import { uid } from './defaults';

export type PropCategory = 'dimensions' | 'construction' | 'doors' | 'drawers' | 'hardware' | 'materials' | 'finish' | 'shelving' | 'trim' | 'top';
export const categoryLabel: Record<PropCategory, string> = {
  dimensions: 'Sizes', construction: 'Construction', doors: 'Doors', drawers: 'Drawers', hardware: 'Hardware',
  materials: 'Materials', finish: 'Finish', shelving: 'Face rows: doors, drawers, shelves', trim: 'Moulding', top: 'Top',
};
/** Copied by Match properties only when ticked: they decide where a cabinet is and how big. */
export const PLACEMENT_CATEGORIES: PropCategory[] = ['dimensions', 'shelving'];

export interface Choice { v: unknown; label: string }
export interface CabProp {
  id: string;
  label: string;
  category: PropCategory;
  /** How it's edited: a list, a length, yes/no, or only copied (Match properties) as a whole. */
  kind: 'choice' | 'length' | 'bool' | 'copy';
  options?: () => Choice[];
  /** The shop standard it overrides, when it is one. */
  override?: keyof ShopSettings;
  read: (c: Cabinet) => unknown;
  /** The cabinet with only this property changed. */
  write: (c: Cabinet, v: unknown) => Cabinet;
  /** A dimension the cabinet can lock: tools that resize leave it alone. */
  lock?: 'width' | 'height' | 'depth';
  /** Shown only where it means something (a door style's panel choice, and so on). */
  applies?: (c: Cabinet, s: ShopSettings) => boolean;
}

/** One shop-standard override set (or, with undefined, back to following the job), the rest kept. */
export function withOverride<K extends keyof ShopSettings>(c: Cabinet, k: K, v: ShopSettings[K] | undefined): Cabinet {
  const o: Partial<ShopSettings> = { ...c.overrides };
  if (v === undefined) delete o[k]; else o[k] = v;
  return { ...c, overrides: Object.keys(o).length ? o : undefined };
}
const ov = <K extends keyof ShopSettings>(k: K, label: string, category: PropCategory, kind: 'choice' | 'length' | 'copy', options?: () => Choice[], applies?: CabProp['applies']): CabProp => ({
  id: `ov:${k}`, label, category, kind, options, override: k, applies,
  read: (c) => c.overrides?.[k],
  write: (c, v) => withOverride(c, k, v as ShopSettings[K] | undefined),
});
const field = <K extends keyof Cabinet>(k: K, label: string, category: PropCategory, kind: CabProp['kind'], extra: Partial<CabProp> = {}): CabProp => ({
  id: `c:${String(k)}`, label, category, kind, ...extra,
  read: (c) => c[k],
  write: (c, v) => ({ ...c, [k]: v }),
});
const styleOf = (c: Cabinet, s: ShopSettings) => doorStyles.find((d) => d.id === (c.overrides?.doorStyleId ?? s.doorStyleId)) ?? doorStyles[0];

/** A cabinet's face rows copied to another: new ids, so two cabinets never share a row. */
const copyRows = (rows: FaceRow[]) => rows.map((r) => ({ ...structuredClone(r), id: uid('row') }));

export const cabinetProps: CabProp[] = [
  // Sizes: never copied or set unless asked for, and skipped where locked
  field('width', 'Width', 'dimensions', 'length', { lock: 'width' }),
  field('height', 'Height', 'dimensions', 'length', { lock: 'height' }),
  field('depth', 'Depth', 'dimensions', 'length', { lock: 'depth' }),
  field('elevation', 'Off the floor', 'dimensions', 'length'),
  // Construction
  ov('construction', 'Case', 'construction', 'choice', () => [{ v: 'faceframe', label: 'Face frame' }, { v: 'frameless', label: 'Frameless' }]),
  ov('endPanel', 'End panels', 'construction', 'choice', () => (Object.keys(panelLabel) as PanelMode[]).map((m) => ({ v: m, label: panelLabel[m] }))),
  ov('stileWidth', 'Stile width', 'construction', 'length'),
  ov('topRailWidth', 'Top rail', 'construction', 'length'),
  ov('bottomRailWidth', 'Bottom rail', 'construction', 'length'),
  ov('midRailWidth', 'Mid rail', 'construction', 'length'),
  ov('ffThickness', 'Face frame thickness', 'construction', 'length'),
  ov('ffOverhang', 'Extra face frame overhang per side', 'construction', 'length'),
  ov('backThickness', 'Back', 'construction', 'length'),
  ov('bottomReveal', 'Bottom below rail', 'construction', 'length'),
  ov('topRailLap', 'Top rail reveal below case-top underside (extended rail, 1/2″ min)', 'construction', 'length'),
  ov('stretcherWidth', 'Stretcher width', 'construction', 'length'),
  ov('shelfSetback', 'Shelf setback', 'construction', 'length'),
  ov('toeKickHeight', 'Toe kick height', 'construction', 'length'),
  ov('toeKickDepth', 'Toe kick depth', 'construction', 'length'),
  ov('endPanelReveal', 'End panel held back', 'construction', 'length'),
  field('centerStile', 'Center stile between door pairs', 'construction', 'bool'),
  // Doors
  ov('doorStyleId', 'Door style (framing bead)', 'doors', 'choice', () => doorStyles.map((d) => ({ v: d.id, label: d.bead ? `${d.name} (${d.bead})` : d.name }))),
  ov('centerPanel', 'Center panel', 'doors', 'choice', () => centerPanels.map((p) => ({ v: p.code, label: `${p.code} ${p.name}` })), (c, s) => !!styleOf(c, s).panelChoice),
  ov('outsideEdge', 'Outside edge', 'doors', 'choice', () => outsideEdges.map((e) => ({ v: e.code, label: `${e.code} ${e.name}` })), (c, s) => styleOf(c, s).profile !== 'slab'),
  ov('doorStile', 'Door rail & stile', 'doors', 'choice', () => stileWidths.map((w) => ({ v: w, label: fmt(w) })), (c, s) => styleOf(c, s).profile !== 'slab' && !styleOf(c, s).fixedStile),
  ov('doorMount', 'Doors', 'doors', 'choice', () => [{ v: 'overlay', label: 'Overlay' }, { v: 'inset', label: 'Inset' }]),
  ov('doorOverlay', 'Overlay', 'doors', 'length'),
  ov('doorGap', 'Gap between fronts', 'doors', 'length'),
  ov('insetReveal', 'Inset reveal', 'doors', 'length'),
  // Drawers
  ov('drawerFronts', 'Drawer fronts', 'drawers', 'choice', () => [{ v: 'match', label: 'Match doors' }, { v: 'slab', label: 'Slab' }]),
  ov('frontPanel', 'Drawer front panel', 'drawers', 'choice', () => centerPanels.map((p) => ({ v: p.code, label: `${p.code} ${p.name}` })), (c, s) => !!styleOf(c, s).panelChoice),
  ov('drawerSide', 'Drawer sides', 'drawers', 'choice', () => sideThicknesses.map((t) => ({ v: t, label: fmt(t) }))),
  // Hardware
  ov('hingeType', 'Hinges', 'hardware', 'choice', () => (Object.keys(hingeTypes) as HingeType[]).map((k) => ({ v: k, label: hingeTypes[k].name }))),
  ov('drawerSlide', 'Drawer slides', 'hardware', 'choice', () => [{ v: 'tandem', label: 'Blum Tandem (undermount)' }, { v: 'sidemount', label: 'Side mount' }]),
  // Materials and finish
  ov('plywood', 'Case plywood', 'materials', 'copy'),
  ov('woodSpecies', 'Solid wood', 'materials', 'copy'),
  ov('finish', 'Finish', 'finish', 'choice', () => [{ v: 'paint', label: 'Paint grade' }, { v: 'stain', label: 'Stain grade' }]),
  field('paint', 'Accent paint color', 'finish', 'copy'),
  // Moulding and top: copied whole
  field('crown', 'Crown', 'trim', 'copy'),
  field('lightRail', 'Light rail', 'trim', 'copy'),
  field('baseMold', 'Base cap', 'trim', 'copy'),
  field('base', 'Base (toe kick, furniture base)', 'trim', 'copy'),
  field('countertop', 'Countertop', 'top', 'bool'),
  field('topKind', 'Top material', 'top', 'copy'),
  field('topThickness', 'Top thickness', 'top', 'copy'),
  field('topProfile', 'Top edge profile', 'top', 'copy'),
  field('topEdge', 'Top edge', 'top', 'copy'),
  // The face rows: doors, drawers, shelves and their heights, copied with new ids
  { id: 'c:rows', label: 'Face rows (doors, drawers, shelves, row heights)', category: 'shelving', kind: 'copy', read: (c) => c.rows, write: (c, v) => ({ ...c, rows: copyRows(v as FaceRow[]) }) },
];
export const propById = (id: string) => cabinetProps.find((p) => p.id === id);

/** What a property is across several cabinets: one value, or mixed. */
export function shared(cabs: Cabinet[], p: CabProp): { mixed: boolean; value: unknown } {
  const vals = cabs.map((c) => JSON.stringify(p.read(c) ?? null));
  const mixed = new Set(vals).size > 1;
  return { mixed, value: mixed ? undefined : p.read(cabs[0]) };
}

/** A size locked on the cabinet itself, or (width) by a locked assembly it belongs to. */
export const isLocked = (c: Cabinet, d: 'width' | 'height' | 'depth') => !!c.locks?.[d] || (d === 'width' && !!c.asm?.locked);

/**
 * Set one property on several cabinets: only that property changes on each. A locked dimension is
 * left as it is on that cabinet, and named in `kept`.
 */
export function setProp(cabs: Cabinet[], ids: string[], p: CabProp, v: unknown): { cabinets: Cabinet[]; kept: string[] } {
  const kept: string[] = [];
  const cabinets = cabs.map((c) => {
    if (!ids.includes(c.id)) return c;
    if (p.lock && isLocked(c, p.lock) && JSON.stringify(p.read(c)) !== JSON.stringify(v)) { kept.push(c.name); return c; }
    return p.write(c, v);
  });
  return { cabinets, kept };
}

/**
 * Match properties: the chosen properties copied from one cabinet to others, nothing else. Sizes and
 * face rows only when they're among those chosen; identity, placement (wall, offset, elevation unless
 * chosen) and anything not on the list are never touched. Locked sizes stay, named in `kept`.
 */
export function matchProps(cabs: Cabinet[], sourceId: string, targetIds: string[], propIds: string[]): { cabinets: Cabinet[]; kept: string[] } {
  const src = cabs.find((c) => c.id === sourceId);
  if (!src) return { cabinets: cabs, kept: [] };
  let out = cabs;
  const kept: string[] = [];
  for (const id of propIds) {
    const p = propById(id);
    if (!p) continue;
    const r = setProp(out, targetIds.filter((t) => t !== sourceId), p, structuredClone(p.read(src)));
    out = r.cabinets;
    kept.push(...r.kept.map((n) => `${n} (${p.label.toLowerCase()})`));
  }
  return { cabinets: out, kept };
}
