// Backs from the case plywood? Cabinet backs are usually the only parts cut from 1/2" plywood, so a
// job can buy a whole 1/2" sheet for a few backs and leave most of it in the scrap pile. This looks
// at the sheet layouts both ways, the job's back thickness and backs from the case plywood (3/4"),
// and says which buys less: fewer sheets in all, or less money when the sheets are priced.
// It only advises. Changing the back is the owner's call (Settings, or a cabinet's Back), because it
// changes the construction: the back sits in a wider rabbet and every shelf gets that much shallower.
import type { Project } from './types';
import { cutStock, defaultCutlist, optimizerParts, sheetMaterial } from './cutlist';
import { optimize, type MaterialResult } from './optimizer';

export interface SheetPlan {
  /** Sheets of the back plywood, and how much of them the parts use (0–1). */
  backSheets: number;
  backYield: number;
  /** Area left over on the back plywood, in square feet. */
  backLeftSqFt: number;
  /** Every sheet the job buys, all materials. */
  totalSheets: number;
  /** Their cost, or null when some sheet in the job has no price. */
  cost: number | null;
  bySheet: { material: string; sheets: number }[];
}

export interface BackAdvice {
  verdict: 'switch' | 'low-yield' | 'fine' | 'none';
  /** One sentence for the screen. */
  text: string;
  backMaterial: string;
  altMaterial: string;
  current: SheetPlan;
  alt: SheetPlan | null;
  /** Money saved by the switch (negative = it costs more), when both plans are priced. */
  saving: number | null;
  /** How much shallower each shelf and the inside of each case gets with the thicker back. */
  depthLoss: number;
}

/** The 1/2" plywood counts as poorly used below this share of the sheets bought. */
export const LOW_YIELD = 0.6;

function plan(results: MaterialResult[], backMat: string): SheetPlan {
  const back = results.find((m) => m.material === backMat);
  const area = back?.sheets.reduce((t, s) => t + s.stock.length * s.stock.width, 0) ?? 0;
  const used = back?.sheets.reduce((t, s) => t + s.usedArea, 0) ?? 0;
  const sheets = results.flatMap((m) => m.sheets);
  return {
    backSheets: back?.sheets.length ?? 0,
    backYield: area ? used / area : 0,
    backLeftSqFt: (area - used) / 144,
    totalSheets: sheets.length,
    cost: sheets.every((s) => s.stock.price > 0) ? sheets.reduce((t, s) => t + s.stock.price, 0) : null,
    bySheet: results.filter((m) => m.sheets.length).map((m) => ({ material: m.material, sheets: m.sheets.length })),
  };
}

const sheetsText = (n: number) => `${n} sheet${n === 1 ? '' : 's'}`;
const money = (n: number) => `$${Math.abs(n).toFixed(2)}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function backAdvice(p: Project): BackAdvice {
  const s = p.settings;
  const data = p.cutlist ?? defaultCutlist(p);
  const backMat = sheetMaterial('back', p) ?? '';
  const altMat = sheetMaterial('box', p) ?? '';
  const run = (q: Project) => optimize(optimizerParts(q, data), cutStock(q, data), data.options);
  const current = plan(run(p), backMat);
  const none = (text: string): BackAdvice => ({ verdict: 'none', text, backMaterial: backMat, altMaterial: altMat, current, alt: null, saving: null, depthLoss: 0 });
  if (!s.backThickness || s.backThickness >= s.boxThickness || backMat === altMat) return none('The backs are already cut from the case plywood.');
  if (!current.backSheets) return none(`Nothing in the job is cut from ${backMat}.`);

  const altProject: Project = { ...p, settings: { ...s, backThickness: s.boxThickness } };
  const altRes = run(altProject);
  const alt = plan(altRes, backMat);
  // What still needs the back plywood once the backs move (drawer bottoms, hand-entered parts)
  const others = [...new Set((altRes.find((m) => m.material === backMat)?.sheets ?? []).flatMap((sh) => sh.placed.map((x) => x.part.label.replace(/^\S+ /, '').replace(/ \(\d+ of \d+\)$/, ''))))];
  if (alt.backSheets >= current.backSheets) {
    return { ...none(`The ${sheetsText(current.backSheets)} of ${backMat} ${current.backSheets === 1 ? 'is' : 'are'} ${pct(current.backYield)} used, but the backs aren't what fills ${current.backSheets === 1 ? 'it' : 'them'}: ${others.slice(0, 4).join(', ')}${others.length > 4 ? '…' : ''} need it anyway.`), verdict: current.backYield < LOW_YIELD ? 'low-yield' : 'fine', alt };
  }
  const saving = current.cost != null && alt.cost != null ? current.cost - alt.cost : null;
  const depthLoss = s.boxThickness - s.backThickness;
  const fewer = alt.totalSheets < current.totalSheets;
  const better = saving != null ? saving > 0.005 : fewer;
  const used = `The ${sheetsText(current.backSheets)} of ${backMat} ${current.backSheets === 1 ? 'is' : 'are'} ${pct(current.backYield)} used (${Math.round(current.backLeftSqFt)} sq ft left over).`;
  const altSheets = alt.bySheet.find((b) => b.material === altMat)?.sheets ?? 0;
  const curAltSheets = current.bySheet.find((b) => b.material === altMat)?.sheets ?? 0;
  const switchText = `Backs from ${altMat} take ${sheetsText(altSheets - curAltSheets)} more of it and leave ${alt.backSheets === 0 ? `no ${backMat}` : `${sheetsText(alt.backSheets)} of ${backMat} (still needed for ${others.slice(0, 3).join(', ').toLowerCase()}${others.length > 3 ? '…' : ''})`}`;
  const after = (verb: string) => `${switchText}${saving != null ? `, ${verb} ${money(saving)} in sheet goods` : current.totalSheets === alt.totalSheets ? ', the same number of sheets in all' : `, ${sheetsText(Math.abs(current.totalSheets - alt.totalSheets))} ${fewer ? 'fewer' : 'more'} in all`}; shelves and the inside of each case get ${depthLoss === 0.25 ? '1/4"' : `${+depthLoss.toFixed(3)}"`} shallower.`;
  const base = { backMaterial: backMat, altMaterial: altMat, current, alt, saving, depthLoss };
  if (better) return { ...base, verdict: 'switch', text: `${used} ${after('saving')}` };
  if (current.backYield < LOW_YIELD) return { ...base, verdict: 'low-yield', text: `${used} ${after('costing')} Keep the leftover for another job's backs.` };
  return { ...base, verdict: 'fine', text: `${used} That's a reasonable yield; backs from ${altMat} would not save anything.` };
}
