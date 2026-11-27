// A day's labor, checked: everything on the clock in order (timer entries, desk time detected in
// Cabinet Studio, entries typed in, kiosk and iPhone entries), with the day's appointments, confirmed
// arrivals and departures, and the CNC's runs beside them; and what needs a look: time missing inside
// the working day, entries over each other, a forgotten timer, an unusually long stretch, project work
// on the shop's own time (unassigned), detected time not confirmed yet, entries an offline change
// rewrote, and appointments with nothing on the clock. Confirmed, estimated and provisional time are
// kept apart throughout.
import type { Entry } from '../shop/shop';
import type { MachineRun } from './ownerTime';

export interface DayInput {
  entries: Entry[];
  /** The running timer (from when), if any. */
  timer?: { jobId: string; phase: string; start: number } | null;
  appointments: { id?: string; kind: string; start: number; end: number; who?: string; jobId?: string }[];
  presence: { kind: 'arrive' | 'depart'; place: string; at: number }[];
  runs: MachineRun[];
  dayStart: number;
  dayEnd: number;
  now: number;
  /** Activities that belong to a project (for unassigned time), and the shop job's id. */
  projectActivities: Set<string>;
  shopJob: string;
  /** Ignore gaps shorter than this (minutes; default 15), and flag stretches longer than this (hours; default 4). */
  gapMinutes?: number;
  longHours?: number;
  maxHours?: number;
}

export type IssueKind = 'gap' | 'overlap' | 'forgotten' | 'long' | 'unassigned' | 'unconfirmed' | 'changed' | 'appointment';
export interface Issue { kind: IssueKind; text: string; start: number; end: number; ids: string[] }
export interface DayCheck {
  items: ({ type: 'entry'; e: Entry } | { type: 'appointment'; a: DayInput['appointments'][number] } | { type: 'presence'; p: DayInput['presence'][number] } | { type: 'run'; r: MachineRun } | { type: 'timer'; start: number; phase: string; jobId: string })[];
  issues: Issue[];
  hours: { confirmed: number; estimated: number; provisional: number; running: number; gaps: number; machine: number };
  /** The working day as far as the records show: first to last thing on the clock or confirmed arrival and departure. */
  workingFrom?: number;
  workingTo?: number;
  /** Labor on the clock (any status) over the working day, 0 to 1. */
  completeness: number;
}

const H = 36e5, MIN = 6e4;
const t = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function checkDay(i: DayInput): DayCheck {
  const inDay = <T extends { start: number; end: number }>(x: T) => x.end > i.dayStart && x.start < i.dayEnd;
  const entries = i.entries.filter(inDay).sort((a, b) => a.start - b.start);
  const runs = i.runs.filter(inDay);
  const appts = i.appointments.filter(inDay);
  const pres = i.presence.filter((p) => p.at >= i.dayStart && p.at < i.dayEnd);
  const timer = i.timer && i.timer.start < i.dayEnd ? i.timer : null;
  const clip = (s: number, e: number) => Math.max(0, Math.min(e, i.dayEnd, i.now) - Math.max(s, i.dayStart));
  const issues: Issue[] = [];
  // The working day: from the first thing to the last
  const starts = [...entries.map((e) => e.start), ...pres.filter((p) => p.kind === 'arrive').map((p) => p.at), ...(timer ? [timer.start] : [])];
  const ends = [...entries.map((e) => e.end), ...pres.filter((p) => p.kind === 'depart').map((p) => p.at), ...(timer ? [Math.min(i.now, i.dayEnd)] : [])];
  const from = starts.length ? Math.max(i.dayStart, Math.min(...starts)) : undefined;
  const to = ends.length ? Math.min(i.dayEnd, Math.max(...ends)) : undefined;
  // Gaps: time inside the working day with nothing on the clock
  const covered: [number, number][] = [...entries.map((e) => [e.start, e.end] as [number, number]), ...(timer ? [[timer.start, i.now] as [number, number]] : [])].sort((a, b) => a[0] - b[0]);
  let gapsMs = 0;
  if (from != null && to != null) {
    let cur = from;
    for (const [s, e] of covered) {
      if (s - cur >= (i.gapMinutes ?? 15) * MIN && s <= to) { issues.push({ kind: 'gap', text: `Nothing on the clock ${t(cur)}–${t(s)}`, start: cur, end: s, ids: [] }); gapsMs += s - cur; }
      cur = Math.max(cur, e);
    }
    if (to - cur >= (i.gapMinutes ?? 15) * MIN) { issues.push({ kind: 'gap', text: `Nothing on the clock ${t(cur)}–${t(to)}`, start: cur, end: to, ids: [] }); gapsMs += to - cur; }
  }
  // Entries over each other (from before the clock prevented it, or imported)
  for (let a = 0; a < entries.length; a++) for (let b = a + 1; b < entries.length && entries[b].start < entries[a].end; b++) {
    issues.push({ kind: 'overlap', text: `Two entries over each other ${t(entries[b].start)}–${t(Math.min(entries[a].end, entries[b].end))}`, start: entries[b].start, end: Math.min(entries[a].end, entries[b].end), ids: [entries[a].id, entries[b].id] });
  }
  if (timer && (i.now - timer.start > (i.maxHours ?? 10) * H || timer.start < i.dayStart)) issues.push({ kind: 'forgotten', text: `The timer has run since ${t(timer.start)}${timer.start < i.dayStart ? ' (yesterday)' : ''}: when did work stop?`, start: timer.start, end: i.now, ids: [] });
  for (const e of entries) {
    if (e.end - e.start > (i.longHours ?? 4) * H) issues.push({ kind: 'long', text: `${Math.round((e.end - e.start) / H * 10) / 10} hours without a break or a change (${t(e.start)}–${t(e.end)})`, start: e.start, end: e.end, ids: [e.id] });
    if (e.jobId === i.shopJob && i.projectActivities.has(String(e.phase))) issues.push({ kind: 'unassigned', text: `Project work on the shop’s own time${e.note ? ` (${e.note})` : ''}: which project?`, start: e.start, end: e.end, ids: [e.id] });
    if (e.review) issues.push({ kind: 'changed', text: e.review, start: e.start, end: e.end, ids: [e.id] });
  }
  const prov = entries.filter((e) => e.status === 'provisional');
  if (prov.length) issues.push({ kind: 'unconfirmed', text: `${prov.length} stretch${prov.length === 1 ? '' : 'es'} of desk time detected, not confirmed`, start: prov[0].start, end: prov[prov.length - 1].end, ids: prov.map((e) => e.id) });
  for (const a of appts) if (a.end <= i.now && !covered.some(([s, e]) => e > a.start && s < a.end)) issues.push({ kind: 'appointment', text: `${a.kind[0].toUpperCase() + a.kind.slice(1)}${a.who ? ` with ${a.who}` : ''} at ${t(a.start)}: nothing on the clock`, start: a.start, end: a.end, ids: [] });
  const sum = (f: (e: Entry) => boolean) => entries.filter(f).reduce((s, e) => s + clip(e.start, e.end), 0) / H;
  const hours = { confirmed: sum((e) => !e.status || e.status === 'confirmed'), estimated: sum((e) => e.status === 'estimated'), provisional: sum((e) => e.status === 'provisional'), running: timer ? clip(timer.start, i.now) / H : 0, gaps: gapsMs / H, machine: runs.reduce((s, r) => s + clip(r.start, r.end), 0) / H };
  const tracked = hours.confirmed + hours.estimated + hours.provisional + hours.running;
  const items: DayCheck['items'] = [
    ...entries.map((e) => ({ type: 'entry' as const, e })), ...appts.map((a) => ({ type: 'appointment' as const, a })), ...pres.map((p) => ({ type: 'presence' as const, p })), ...runs.map((r) => ({ type: 'run' as const, r })),
    ...(timer ? [{ type: 'timer' as const, start: timer.start, phase: timer.phase, jobId: timer.jobId }] : []),
  ].sort((x, y) => ('e' in x ? x.e.start : 'a' in x ? x.a.start : 'p' in x ? x.p.at : 'r' in x ? x.r.start : x.start) - ('e' in y ? y.e.start : 'a' in y ? y.a.start : 'p' in y ? y.p.at : 'r' in y ? y.r.start : y.start));
  return { items, issues: issues.sort((a, b) => a.start - b.start), hours, ...(from != null ? { workingFrom: from } : {}), ...(to != null ? { workingTo: to } : {}), completeness: tracked + hours.gaps > 0 ? tracked / (tracked + hours.gaps) : 1 };
}

/** Labor tracking over many days: the share of the working days on the clock, and how much is confirmed. */
export function trackingCompleteness(days: DayCheck[]) {
  const tracked = days.reduce((s, d) => s + d.hours.confirmed + d.hours.estimated + d.hours.provisional + d.hours.running, 0);
  const gaps = days.reduce((s, d) => s + d.hours.gaps, 0);
  const confirmed = days.reduce((s, d) => s + d.hours.confirmed, 0);
  return { days: days.filter((d) => d.items.length).length, tracked, gaps, completeness: tracked + gaps ? tracked / (tracked + gaps) : 1, confirmedShare: tracked ? confirmed / tracked : 1, openIssues: days.reduce((s, d) => s + d.issues.filter((x) => x.kind !== 'gap' || x.end - x.start > 30 * MIN).length, 0) };
}
