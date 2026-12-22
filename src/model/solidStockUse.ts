// The job's solid stock as the shop buys and cuts it (CS-663): the board-by-board plan over every width
// the supplier stocks, used by the cut lists, the shop packet, the purchase list and the shop checklist.
// The quote is not built from this: it keeps its own face frame calculation, so no price moves with it.
import type { Project } from './types';
import { solidStockPlan, type BuyLine, type SolidStockPlan } from './solidStock';

const cache = new WeakMap<Project, SolidStockPlan>();
/** The plan for a project (worked out once per project object). */
export function jobSolidStock(p: Project): SolidStockPlan {
  let x = cache.get(p);
  if (!x) { x = solidStockPlan(p); cache.set(p, x); }
  return x;
}

/** The boards to buy (D), without boards already in the shop. */
export const boardsToBuy = (plan: SolidStockPlan): BuyLine[] => plan.purchase.filter((l) => l.kind !== 'inventory');

/** A board length in feet: 12'. */
export const feetOf = (inches: number) => `${+(inches / 12).toFixed(2)}'`;

/** "red oak 3/4 x 7-1/4, 12'" */
export const boardText = (l: BuyLine) => `${l.species.toLowerCase()} ${l.size}, ${feetOf(l.l)}`;

/** The purchase record that carries the solid lumber; older jobs saved it under its earlier name. */
export const SOLID_LUMBER = 'Solid lumber';
export const sameSupplier = (a: string, b: string) => a === b || ([a, b].every((x) => x === SOLID_LUMBER || x === 'Face frame lumber'));
