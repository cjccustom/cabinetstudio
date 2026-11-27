// Decisions the client has to make (a door style, a paint color, pulls, the island or not): what's
// required, the options with what each does to the price, a deadline, what waits on it (ordering,
// production), and the choice once made: by whom, when, and against which design. A choice that
// changes the price of a signed job goes through a change order before it counts; one that doesn't,
// or on a job not yet signed, is recorded as approved.
import { uid } from './defaults';

export interface DecisionOption { id: string; label: string; /** What it adds to (or takes off) the price, against the design as quoted. */ priceDelta: number; note?: string }
export interface Decision {
  id: string;
  title: string;
  options: DecisionOption[];
  required: boolean;
  /** YYYY-MM-DD. */
  deadline?: string;
  /** What can't go ahead until it's made. */
  affects?: ('purchasing' | 'production')[];
  /** The choice: which option, by whom, when, against which design (fingerprint) and alternative. */
  chosen?: { optionId: string; by: string; at: number; fingerprint: string; altName?: string; from: 'client' | 'shop' };
  /** On a signed job with a price change: the change order it waits on (approved: it counts). */
  changeOrder?: { id?: string; number?: number; approved?: boolean };
}
export const newDecision = (title: string, options: string[] = []): Decision => ({ id: uid('dec'), title, required: true, options: options.map((label) => ({ id: uid('opt'), label, priceDelta: 0 })) });

export type DecisionState = 'open' | 'overdue' | 'awaiting change order' | 'made';
/** Where a decision stands. A price change on a signed job isn't made until its change order is approved. */
export function decisionState(d: Decision, today: string): DecisionState {
  if (d.chosen) {
    const opt = d.options.find((o) => o.id === d.chosen!.optionId);
    if (opt && opt.priceDelta !== 0 && d.changeOrder && !d.changeOrder.approved) return 'awaiting change order';
    return 'made';
  }
  return d.deadline && d.deadline < today ? 'overdue' : 'open';
}
/** Required decisions not yet made, soonest deadline first. */
export const pendingDecisions = (list: Decision[], today = new Date().toISOString().slice(0, 10)) =>
  list.filter((d) => d.required && decisionState(d, today) !== 'made').sort((a, b) => (a.deadline ?? '9').localeCompare(b.deadline ?? '9'));

/**
 * Record a choice. On a signed job, a choice that changes the price needs a change order (returned as
 * what it should say), and isn't counted as made until that's approved.
 */
export function choose(d: Decision, optionId: string, by: string, fingerprint: string, signed: boolean, from: 'client' | 'shop' = 'client', altName?: string, at = Date.now()): { decision: Decision; changeOrder?: { title: string; amount: number } } {
  const opt = d.options.find((o) => o.id === optionId);
  if (!opt) return { decision: d };
  const decision: Decision = { ...d, chosen: { optionId, by, at, fingerprint, from, ...(altName ? { altName } : {}) } };
  if (signed && opt.priceDelta !== 0) return { decision: { ...decision, changeOrder: { approved: false } }, changeOrder: { title: `${d.title}: ${opt.label}`, amount: opt.priceDelta } };
  return { decision };
}

/** What a decision holds up, while it's still open. */
export const blocksWork = (d: Decision, what: 'purchasing' | 'production', today: string) => d.required && (d.affects ?? []).includes(what) && decisionState(d, today) !== 'made';
