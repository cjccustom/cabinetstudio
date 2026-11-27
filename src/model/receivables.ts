// Money coming in: every sold job's payments (received, invoiced and waiting, or still to come), with
// when each is expected. Jobs sold on a Word contract carry their own schedule and what's been received;
// jobs signed on the client portal follow the signed total and the payment rules the proposal showed,
// plus approved change orders, with payments taken from the portal's invoices. When a payment comes in
// is never certain: one tied to the install picks up the install date from the calendar, and any line
// can be given an expected date by hand (kept in the shop's shared data, so it never touches the design).
import type { Project } from './types';
import { contractTotal } from './contract';
import { paymentSchedule } from './schedule';
import type { Appointment, JobStatus } from '../portal';

export type RecStatus = 'received' | 'invoiced' | 'upcoming';
export interface RecLine {
  /** Stable within the job: the payment's place in its schedule (or "co-<id>" for a change order). */
  key: string;
  label: string;
  amount: number;
  status: RecStatus;
  /** Received: the date it came in (YYYY-MM-DD). */
  on?: string;
  /** When it's expected (YYYY-MM-DD), and where that came from. */
  expected?: string;
  expectedFrom?: 'set' | 'install' | 'delivery';
  /** Part of it already in (a partial payment against this line). */
  partial?: number;
  /** A change order billed on its own: its invoice. */
  coInvoice?: string;
}
export interface RecJob {
  folderId: string;
  name: string;
  path: string;
  stage: string;
  /** Where the numbers come from. */
  source: 'contract' | 'portal' | 'none';
  total: number;
  received: number;
  lines: RecLine[];
  /** Why there's nothing to list (no signed amount yet). */
  note?: string;
}

const ymd = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The calendar date for a payment tied to an event: the job's next install (or delivery), or for the last payment the install's last day. */
function fromCalendar(label: string, appts: Appointment[], last: boolean): Pick<RecLine, 'expected' | 'expectedFrom'> {
  const installs = appts.filter((a) => a.kind === 'install').sort((a, b) => a.start.localeCompare(b.start));
  const deliveries = appts.filter((a) => a.kind === 'delivery').sort((a, b) => a.start.localeCompare(b.start));
  const day = (a: Appointment) => ymd(new Date(a.start).getTime());
  if (/deliver/i.test(label) && deliveries.length) return { expected: day(deliveries[0]), expectedFrom: 'delivery' };
  if (/install/i.test(label) && !/complet/i.test(label) && installs.length) return { expected: day(installs[0]), expectedFrom: 'install' };
  // The final payment: when the install wraps up (the last install day on the calendar)
  if (last && /complet|balance|final|punch/i.test(label) && installs.length) return { expected: day(installs[installs.length - 1]), expectedFrom: 'install' };
  return {};
}

/**
 * The payment schedule as signed: kept with the proposal version they signed (labels and shares), at
 * the signed total, the first payment being the deposit they signed for. A version signed before
 * schedules were kept: the signed deposit and the balance. Neither: the design's settings now.
 */
export function signedSchedule(p: Project, version: number, total: number, deposit?: number): RecLine[] {
  const kept = p.portal?.published?.[String(version)]?.schedule;
  const r = (v: number) => Math.round(v * 100) / 100;
  let lines: { label: string; amount: number }[];
  if (kept?.length) {
    lines = kept.map((k, i) => ({ label: k.label, amount: i === 0 && deposit != null ? deposit : r(total * k.pct) }));
    lines[lines.length - 1].amount = r(total - lines.slice(0, -1).reduce((t, l) => t + l.amount, 0));
  } else if (deposit != null) lines = [{ label: 'Deposit due at agreement', amount: deposit }, { label: 'Final payment due upon completion', amount: r(total - deposit) }];
  else lines = paymentSchedule(p, total).map((l) => ({ label: l.label, amount: l.amount }));
  return lines.filter((l) => l.amount > 0).map((l, i) => ({ key: String(i), label: l.label, amount: l.amount, status: 'upcoming' }));
}

/**
 * Payments against the obligation they were for: a deposit invoice's payments to the first line, a
 * change order's invoice to its line, a final invoice to the last; anything over (or on an invoice
 * of no kind) fills the earliest open lines. An open invoice marks its line invoiced.
 */
export function allocateByInvoice(lines: RecLine[], invoices: { id: string; kind: string; amount: number; balance: number; paid: boolean; createdAt: number; payments?: { at: number }[] }[]) {
  const target = (x: (typeof invoices)[number]) => (x.kind === 'deposit' ? lines[0] : x.kind === 'final' ? lines[lines.length - 1] : lines.find((l) => l.coInvoice === x.id)) ?? null;
  const got = new Map<RecLine, number>();
  let pool = 0;
  let lastOn: string | undefined;
  for (const x of invoices) {
    const paid = x.amount - x.balance;
    const on = x.payments?.length ? ymd(Math.max(...x.payments.map((y) => y.at))) : x.paid ? ymd(x.createdAt) : undefined;
    if (on && (!lastOn || on > lastOn)) lastOn = on;
    const t = target(x);
    if (t) {
      const room = t.amount - (got.get(t) ?? 0);
      const put = Math.max(0, Math.min(room, paid));
      got.set(t, (got.get(t) ?? 0) + put);
      pool += paid - put;
      if (!x.paid && x.balance > 0.5) t.status = 'invoiced';
    } else pool += paid;
  }
  for (const l of lines) {
    const room = l.amount - (got.get(l) ?? 0);
    if (pool > 0.5 && room > 0.5) { const put = Math.min(room, pool); got.set(l, (got.get(l) ?? 0) + put); pool -= put; }
    const have = got.get(l) ?? 0;
    if (have >= l.amount - 0.5) { l.status = 'received'; l.on = lastOn; l.partial = undefined; }
    else if (have > 0.5) l.partial = Math.round(have);
  }
}

/**
 * One job's receivables. expected: dates set by hand, by line key. appts: this job's appointments.
 */
export function receivablesFor(f: { id: string; name: string; path: string; stage: string }, p: Project | null, portal: JobStatus | undefined, appts: Appointment[], expected: Record<string, string> = {}): RecJob {
  const base = { folderId: f.id, name: f.name, path: f.path, stage: f.stage };
  const finish = (job: RecJob): RecJob => {
    const upcoming = job.lines.filter((l) => l.status !== 'received');
    upcoming.forEach((l) => {
      const set = expected[l.key];
      if (set) { l.expected = set; l.expectedFrom = 'set'; return; }
      if (l.status === 'upcoming') Object.assign(l, fromCalendar(l.label, appts, l === job.lines[job.lines.length - 1]));
    });
    job.received = job.lines.reduce((t, l) => t + (l.status === 'received' ? l.amount : l.partial ?? 0), 0);
    return job;
  };
  // Sold on a contract (a Word quote brought in, or locked in here): its schedule, and what's been received
  const c = p?.contract;
  if (c && c.schedule.length) {
    const lines: RecLine[] = c.schedule.map((s, i) => ({ key: String(i), label: s.label, amount: s.amount, status: s.received ? 'received' : 'upcoming', ...(s.received ? { on: s.received.on } : {}) }));
    return finish({ ...base, source: 'contract', total: contractTotal(c), received: 0, lines });
  }
  // Signed on the portal: the schedule as signed (kept with the version they signed, never the design's
  // settings now), at the signed total, plus approved change orders
  const s = portal?.signed;
  if (p && portal && s && !portal.cancelled) {
    const signedTotal = s.total ?? 0;
    const lines = signedSchedule(p, s.version, signedTotal, s.deposit);
    for (const co of portal.change_orders ?? []) {
      if (!co.approved || co.voided || !co.amount) continue;
      // A credit always comes off the final payment; an extra billed with the final rides on it; billed now: its own line
      if ((co.billing === 'final' || co.amount < 0) && lines.length) { const last = lines[lines.length - 1]; last.amount += co.amount; last.label += ` (${co.amount < 0 ? 'less' : 'with'} change order ${co.number})`; }
      else lines.push({ key: `co-${co.id}`, label: `Change order ${co.number}: ${co.title}`, amount: co.amount, status: 'upcoming', coInvoice: co.invoiceId ?? undefined });
    }
    allocateByInvoice(lines, portal.invoices ?? []);
    const job = finish({ ...base, source: 'portal', total: portal.adjusted_total ?? signedTotal, received: 0, lines });
    if (!p.portal?.published?.[String(s.version)]?.schedule && s.deposit == null) job.note = 'Payment schedule from the design’s current settings (the version signed predates keeping it): check it against the signed agreement.';
    return job;
  }
  return { ...base, source: 'none', total: 0, received: 0, lines: [], note: p ? 'No signed amount: not signed on the portal and no contract brought in.' : 'No saved design in the folder.' };
}

/** "2026-12" for a line's expected month, or "" when it isn't known yet. */
export const monthOf = (l: RecLine) => (l.status === 'invoiced' ? 'now' : l.expected ? l.expected.slice(0, 7) : '');

/** Totals still to come in, by month ("now" for invoiced and waiting, "" for not scheduled yet). */
export function byMonth(jobs: RecJob[]): { month: string; amount: number; count: number }[] {
  const m = new Map<string, { amount: number; count: number }>();
  for (const j of jobs) for (const l of j.lines) {
    if (l.status === 'received') continue;
    const k = monthOf(l), r = m.get(k) ?? { amount: 0, count: 0 };
    r.amount += l.amount - (l.partial ?? 0); r.count++;
    m.set(k, r);
  }
  const order = (k: string) => (k === 'now' ? '0' : k === '' ? '9' : `1${k}`);
  return [...m.entries()].map(([month, v]) => ({ month, ...v })).sort((a, b) => order(a.month).localeCompare(order(b.month)));
}
