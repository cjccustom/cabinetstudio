// The payment schedule on the purchase agreement: payments before the last, each a share of the
// total or a set amount, and the final payment for whatever is left. Default: 30% deposit at
// agreement, the balance on completion.
import type { Project } from './types';

export interface PaymentStep { id: string; label: string; /** Share of the total, 0.3 = 30%. */ pct?: number; /** Or a set amount. */ amount?: number }
export const defaultPayments: PaymentStep[] = [{ id: 'deposit', label: 'Deposit due at agreement', pct: 0.3 }];
export const defaultFinalLabel = 'Final payment due upon completion';

export interface ScheduleLine { label: string; amount: number; pct: number }

export const paymentsOf = (p: Project): PaymentStep[] => (p.quote?.payments?.length ? p.quote.payments : defaultPayments);

/** The automatic schedule's numbers: the built-in deposit, the site-finished split, when it goes to three payments, and furniture. */
export const AUTO = { builtDeposit: 0.3, atInstall: 0.5, threeOver: 10000, furnitureDeposit: 0.5 };

/** How the job splits between built-ins and furniture, and whether the built-ins are painted on site. */
export interface ScheduleSplit { furnitureShare: number; site: boolean }

/** The automatic schedule for a total, split between built-ins and furniture as the job is. */
export function autoSchedule(total: number, sp: ScheduleSplit): ScheduleLine[] {
  const F = Math.round(total * sp.furnitureShare), B = total - F;
  const three = sp.site && B > AUTO.threeOver;
  const lines: { label: string; amount: number }[] = [];
  const dep = Math.round(B * AUTO.builtDeposit + F * AUTO.furnitureDeposit);
  lines.push({ label: 'Deposit due at agreement', amount: dep });
  let left = total - dep;
  if (F && B) { const f = F - Math.round(F * AUTO.furnitureDeposit); lines.push({ label: 'Furniture balance due on delivery', amount: f }); left -= f; }
  if (!B) lines.push({ label: 'Balance due on delivery', amount: left });
  else if (three) { const i = Math.round(B * AUTO.atInstall); lines.push({ label: 'Due at installation, before painting', amount: i }); lines.push({ label: 'Final payment due upon completion, after painting', amount: left - i }); }
  else lines.push({ label: sp.site ? defaultFinalLabel : 'Balance due at installation', amount: left });
  return lines.map((l) => ({ ...l, pct: total ? l.amount / total : 0 }));
}

/** Set by the quote: how a job splits between built-ins and furniture (kept here so the schedule needs no quote import). */
let splitOf: ((p: Project) => ScheduleSplit) | null = null;
export const setScheduleSplit = (f: (p: Project) => ScheduleSplit) => { splitOf = f; };
/** The schedule follows what's built: on a job set to it, with no payments set by hand. */
export const isAuto = (p: Project) => !!p.quote?.autoSchedule && !p.quote?.payments?.length && !!splitOf;

/** Each payment in dollars (rounded to the dollar), the final one taking the remainder so they add to the total. */
export function paymentSchedule(p: Project, total: number): ScheduleLine[] {
  if (isAuto(p)) return autoSchedule(total, splitOf!(p));
  const steps = paymentsOf(p);
  const out: ScheduleLine[] = [];
  let left = total;
  for (const s of steps) {
    const amt = Math.max(0, Math.min(left, Math.round(s.amount != null ? s.amount : total * (s.pct ?? 0))));
    out.push({ label: s.label.trim() || 'Payment', amount: amt, pct: total ? amt / total : 0 });
    left -= amt;
  }
  out.push({ label: p.quote?.finalPaymentLabel?.trim() || defaultFinalLabel, amount: left, pct: total ? left / total : 0 });
  return out;
}

/** "30%" for the share a payment is of the total, for the options note. */
export const pctText = (v: number) => `${Math.round(v * 100)}%`;
