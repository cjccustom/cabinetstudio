// What stain-grade work and plywood look like in the 3D view: a natural (clear or light stain) tone
// for each species, close enough to read red oak from maple at a glance. Not a finish sample.
import type { Finishes, ShopSettings } from './types';

// Each under a clear coat, the way a finished sample board looks: warmer and a little deeper than the raw
// wood, without the orange cast a flat swatch picks up under warm light
const species: Record<string, string> = {
  'red oak': '#c49b72', 'white oak': '#c2a47c', 'quartersawn white oak': '#bb9d74', 'quarter-sawn white oak': '#bb9d74', 'hard maple': '#e6d3b0', maple: '#e6d3b0',
  'soft maple': '#dfc8a2', birch: '#e2cda8', cherry: '#b2724f', walnut: '#6a4a37', poplar: '#d4c7a0', sapele: '#93593c',
  mahogany: '#975c40', 'sapele mahogany': '#93593c', pine: '#dfbd8a', fir: '#d6ad7c', hickory: '#cdae87', ash: '#dbc9a5', alder: '#c99c76',
};

/** A species' natural tone, if it's one we know (matched loosely: "Red oak, 4/4" is red oak). */
export function woodColor(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const n = name.toLowerCase().replace(/,.*$/, '').replace(/\bplywood\b|\bprefinished\b|\bpaint-grade\b/g, '').trim();
  return species[n] ?? Object.entries(species).find(([k]) => n.includes(k))?.[1];
}

/**
 * The colors a cabinet is drawn in: the job's paint, or on stain grade the face frame species
 * (unless a stain color was picked); the case interior in the job's plywood.
 */
export function finishColors(s: ShopSettings, f: Finishes, own?: { hex: string }): { paint: string; box: string } {
  const stain = s.finish === 'stain' ? f.stain ?? woodColor(s.woodSpecies) ?? f.wood : undefined;
  // A cabinet painted its own color (an accent island)
  if (!stain && own) return { paint: own.hex, box: s.plywood && !/prefinished|paint-grade|mdf/i.test(s.plywood) ? woodColor(s.plywood) ?? f.box : f.box };
  const ply = s.plywood && !/prefinished|paint-grade|mdf/i.test(s.plywood) ? woodColor(s.plywood) : undefined;
  return { paint: stain ?? f.paint, box: ply ?? f.box };
}
