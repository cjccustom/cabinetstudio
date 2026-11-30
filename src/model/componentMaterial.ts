// Materials by component (6.6b): a table's or case piece's parts can each have their own species and grain
// direction (a walnut top on a maple base; quartersawn fronts on a plain case; a cross-grain panel). Each part
// is keyed by a stable component id (a table's part role; a case piece's named component), so a choice stays
// with its component through every resize. Nothing set: everything is exactly as before, the piece's species
// along each part's length.
//
// What a choice carries through: the part list (species, grain, solid lumber or sheet/veneer; a part whose
// grain runs across has its length and width given with the grain, as cut lists read them, while its geometry
// is unchanged), board feet and lumber or sheet cost by species, the 3D texture (turned with the grain), and
// the checks wood needs: wood moves across its grain (so a top whose grain runs across moves along its
// length), and a solid leg, rail or stretcher with its grain across is short-grained and weak.
import type { TablePart } from './tableParts';

export type Grain = 'length' | 'width';
export interface ComponentMaterial { species?: string; grain?: Grain }
export type ComponentMaterials = Record<string, ComponentMaterial>;
export type Stock = 'solid' | 'sheet';

/** Components of a table (by part role) and of a case piece (named), as the owner sees them. */
export const componentLabels: Record<string, string> = {
  top: 'Top', breadboard: 'Breadboard ends', lip: 'Raised lip', leg: 'Legs', apron: 'Aprons', post: 'Posts and pedestal', foot: 'Feet',
  cleat: 'Cleats', stretcher: 'Stretchers', column: 'Column', leaf: 'Leaves', shelf: 'Shelf', slat: 'Slats',
  sides: 'Case sides', bottom: 'Bottom and sub-top', back: 'Back', faceFrame: 'Face frame', dividers: 'Dividers', drawerFronts: 'Drawer fronts',
  doors: 'Doors', shelves: 'Shelves', legs: 'Legs', plinth: 'Plinth',
};

/** A table part's component: its role (a leaf goes with the top); metal, cushions and hardware have none. */
export function tableComponent(p: TablePart): string | null {
  if (p.role === 'metal' || p.role === 'cushion') return null;
  return p.role === 'leaf' ? 'top' : p.role;
}
/** A case piece part's component, by what the part is. */
export function caseComponent(p: TablePart): string | null {
  const n = p.name;
  if (n === 'Top') return 'top';
  if (n === 'Case side') return 'sides';
  if (n === 'Case bottom and sub-top') return 'bottom';
  if (n === 'Back') return 'back';
  if (/^Face frame (stile|top and bottom rail)/.test(n)) return 'faceFrame';
  if (/divider/i.test(n)) return 'dividers';
  if (n === 'Drawer front') return 'drawerFronts';
  if (n === 'Door') return 'doors';
  if (n === 'Adjustable shelf') return 'shelves';
  if (/^Leg/.test(n)) return 'legs';
  if (n === 'Plinth') return 'plinth';
  return null;
}

/** Whether a case part is lumber or plywood, by the piece's grade (as caseEstimate prices it). */
export function caseStock(p: TablePart, grade: 'paint' | 'stain' | 'solid', ply: number, method?: 'hybrid' | 'traditional'): Stock | null {
  const k = caseComponent(p);
  if (!k) return null;
  // Traditional solid wood: the back, bottom and dividers are lumber too (as the construction builds them)
  if (grade === 'solid' && method === 'traditional' && (k === 'back' || k === 'bottom' || k === 'dividers')) return 'solid';
  if (k === 'back' || k === 'bottom') return 'sheet';
  if (k === 'sides' || k === 'shelves' || k === 'plinth') return grade === 'solid' ? 'solid' : 'sheet';
  if (k === 'dividers' || k === 'faceFrame') return p.thick === ply ? 'sheet' : 'solid';
  return 'solid';
}

/** The species a case part is, before any choice: lumber is the piece's species (poplar when painted); plywood its veneer. */
export function caseDefaultSpecies(stock: Stock, grade: 'paint' | 'stain' | 'solid', species: string): string {
  if (stock === 'solid') return grade === 'paint' ? 'Poplar' : species;
  // (A solid piece's secondary plywood is priced as paint-grade birch, as caseEstimate always has)
  return grade === 'stain' ? species : 'Paint-grade birch';
}

/** A species chosen for any component (what changes material quantities by species; a grain choice alone doesn't). */
export function hasSpeciesChoices(m: ComponentMaterials | undefined): boolean {
  return !!m && Object.values(m).some((x) => !!x?.species?.trim());
}

/** Any component set to something other than its default (a species, or grain across)? */
export function hasComponentChoices(m: ComponentMaterials | undefined): boolean {
  return !!m && Object.values(m).some((x) => !!x && (!!x.species?.trim() || x.grain === 'width'));
}

/**
 * The parts with their component, stock, species and grain. Physical sizes are never changed by a grain choice
 * (6.6b closeout: drawer boxes, hardware and joinery read them); a part whose grain runs across says so, and
 * `cutSize` gives its length and width with the grain, as a cut list or schedule reads them.
 */
export function annotateParts(parts: TablePart[], o: { component: (p: TablePart) => string | null; stock: (p: TablePart) => Stock | null; species: (p: TablePart, stock: Stock) => string; choices?: ComponentMaterials }): TablePart[] {
  return parts.map((p) => {
    const component = o.component(p);
    const stock = component ? o.stock(p) : null;
    if (!component || !stock) return p;
    const choice = o.choices?.[component];
    const species = choice?.species?.trim() || o.species(p, stock);
    const grain: Grain = choice?.grain ?? 'length';
    const noted = grain === 'width' ? { note: `${p.note ? `${p.note}; ` : ''}grain across` } : {};
    return { ...p, ...noted, component, stock, species, grain };
  });
}

/** A part's length and width with the grain (a cut list's sizes): across-grain parts turned; physical sizes stay on the part. */
export const cutSize = (p: { length: number; width: number; grain?: Grain }) => (p.grain === 'width' ? { length: p.width, width: p.length } : { length: p.length, width: p.width });

/** Board feet of a part, rough: one more quarter of thickness for milling, an inch on length and a half on width. */
export const roughBF = (p: TablePart) => (p.qty * (p.length + 1) * (p.width + 0.5) * Math.max(1, p.thick + 0.25)) / 144;

/** Structural solid parts where grain across is short grain (it would snap along the grain). */
const STRUCTURAL = new Set(['leg', 'apron', 'stretcher', 'post', 'foot', 'cleat', 'column', 'slat', 'legs', 'faceFrame', 'plinth']);
/**
 * What the grain choices mean for building it: a solid structural part with its grain across (its long side
 * across the grain) is short-grained; a solid top or panel with its grain across moves along its length instead
 * of its width. Plywood (veneer) has no such limit: its face grain is only how it looks.
 */
export function grainChecks(parts: TablePart[], movementCoef: (species: string) => number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    if (p.stock !== 'solid' || p.grain !== 'width' || !p.component || seen.has(p.component)) continue;
    seen.add(p.component);
    // With the grain across: along the grain is the part's width, across it its length
    const along = cutSize(p).length, across = cutSize(p).width;
    if (STRUCTURAL.has(p.component) && across > along * 1.5) out.push(`${componentLabels[p.component] ?? p.component}: solid with the grain across is short-grained (${across.toFixed(1)}" across the grain, ${along.toFixed(1)}" along it) and can snap. Keep the grain along the part, or make it from plywood.`);
    else if (p.component === 'top' || p.component === 'shelf' || p.component === 'shelves') {
      const moves = across * movementCoef(p.species ?? '') * 4;
      out.push(`${componentLabels[p.component] ?? p.component}: with the grain across, the ${(p.species ?? '').toLowerCase()} moves about ${moves.toFixed(2)}" along its ${across.toFixed(0)}" length through the year. Fasten it so it can move that way (slots across the length), and keep breadboard ends off it.`);
    }
  }
  return out;
}

/** How far to turn a part's wood texture: none along the grain, a quarter turn across it. */
export const grainRotation = (g: Grain | undefined) => (g === 'width' ? Math.PI / 2 : 0);

/**
 * For the customer's scope (6.6b closeout): the components in another species than the piece, said plainly
 * ("legs and aprons in hard maple; drawer fronts in walnut"), or nothing when all are the piece's own.
 */
export function mixedMaterialWords(choices: ComponentMaterials | undefined, base: string): string {
  if (!choices) return '';
  const by = new Map<string, string[]>();
  for (const [k, ch] of Object.entries(choices)) {
    const sp = ch?.species?.trim();
    if (!sp || sp.toLowerCase() === base.toLowerCase()) continue;
    by.set(sp, [...(by.get(sp) ?? []), (componentLabels[k] ?? k).toLowerCase()]);
  }
  const join = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  return [...by.entries()].map(([sp, ks]) => `${join(ks)} in ${/sapele/i.test(sp) ? 'sapele mahogany' : sp.toLowerCase()}`).join('; ');
}
