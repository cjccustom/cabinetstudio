// Stain colors, and how a piece of wood looks under its finish. A stain isn't paint: it soaks into the
// wood and darkens and tints what's there, so the same stain reads differently on maple than on red oak.
// Each stain here is a pigment tone and how strongly it takes; the finished color is the species' own
// tone multiplied by the pigment that much, the way a stain sample looks on a board of that species.
// The names are the common Minwax ones carpenters and clients already know; a custom color can be
// matched to any sample by eye.
import { woodColor } from './woodColors';

/** neutral: how much a gray stain takes the wood's own warmth out (0 to 1). */
export interface Stain { id: string; name: string; pigment: string; strength: number; neutral?: number }

export const stains: Stain[] = [
  { id: 'natural', name: 'Natural', pigment: '#e6cfa8', strength: 0.55 },
  { id: 'golden-oak', name: 'Golden Oak', pigment: '#d49a52', strength: 0.85 },
  { id: 'gunstock', name: 'Gunstock', pigment: '#b8623a', strength: 0.85 },
  { id: 'early-american', name: 'Early American', pigment: '#9b6a3e', strength: 0.88 },
  { id: 'provincial', name: 'Provincial', pigment: '#8a6141', strength: 0.9 },
  { id: 'special-walnut', name: 'Special Walnut', pigment: '#7a5a3f', strength: 0.92 },
  { id: 'red-mahogany', name: 'Red Mahogany', pigment: '#8c3f2a', strength: 0.9 },
  { id: 'dark-walnut', name: 'Dark Walnut', pigment: '#5a3d29', strength: 0.94 },
  { id: 'jacobean', name: 'Jacobean', pigment: '#46332a', strength: 0.96 },
  { id: 'espresso', name: 'Espresso', pigment: '#382a23', strength: 0.97 },
  { id: 'ebony', name: 'Ebony', pigment: '#2a2420', strength: 0.98 },
  { id: 'weathered-oak', name: 'Weathered Oak', pigment: '#b9ab98', strength: 0.85, neutral: 0.55 },
  { id: 'classic-gray', name: 'Classic Gray', pigment: '#9d978f', strength: 0.88, neutral: 0.75 },
];

export const stainById = (id: string | undefined) => stains.find((s) => s.id === id);

const rgb = (hex: string) => { const n = parseInt(hex.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hex = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/** The wood's own tone under a stain (by id), or a custom stain color matched to a sample. */
export function stainedColor(species: string | undefined, stain: string | undefined, custom?: string): string {
  const wood = woodColor(species) ?? '#c8a47a';
  if (stain === 'custom' && custom) return custom;
  const s = stainById(stain);
  if (!s) return wood;
  const w = rgb(wood), pg = rgb(s.pigment);
  const c = w.map((v, i) => v * (1 - s.strength) + ((v * pg[i]) / 255) * s.strength * 1.12);
  // Multiplying tones also deepens their color; real stain on a board reads browner than that, so pull
  // it part way back toward gray at the same lightness
  const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const k = Math.max(0.28 * s.strength, s.neutral ?? 0);
  return hex(c.map((v) => v * (1 - k) + lum * k));
}

/** How a finish reads on a species: clear and oil show the wood (oil a little deeper), stain tints it, paint covers it. */
export interface WoodFinish { finish: 'clear' | 'stain' | 'paint' | 'oil' | 'painter'; species?: string; stain?: string; stainHex?: string; paintHex?: string }
export function finishedColor(f: WoodFinish, paint = '#ece8df'): string {
  if (f.finish === 'paint') return f.paintHex ?? paint;
  if (f.finish === 'stain') return stainedColor(f.species, f.stain, f.stainHex);
  const wood = woodColor(f.species) ?? '#c8a47a';
  if (f.finish === 'oil') return hex(rgb(wood).map((v) => v * 0.9));
  return wood;
}

/** The finish in words for the scope, naming the stain picked: "Special Walnut stain and clear coat finish". */
export function finishWords(f: Pick<WoodFinish, 'finish' | 'stain'>, plain: string): string {
  if (f.finish !== 'stain') return plain;
  const s = stainById(f.stain);
  return f.stain === 'custom' ? 'stain (color matched to your sample) and clear coat finish' : s ? `${s.name} stain and clear coat finish` : plain;
}
