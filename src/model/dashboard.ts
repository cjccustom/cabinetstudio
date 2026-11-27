// The business at a glance, from records already kept. A job's summary (a few numbers and lists) is
// written to the shop's shared data whenever its design is saved, so the dashboard reads summaries,
// one portal listing and the calendar, never every design file; "Refresh from Dropbox" rebuilds the
// summaries on purpose, with the time it was done. Sales and production each have their own status,
// apart from the stage folders (which stay as they are). Each job keeps a history of what happened.
import { presentedSummary } from './presentation';
import type { Project } from './types';
import { priceQuote } from './quote';
import { contractTotal } from './contract';
import { releasedChanged, releaseStatus } from './release';
import { categoryOf } from './ledger';
import { blocking, designChecks } from './validate';
import { designFingerprint } from './revisions';
import { jobKeyOf } from './procurement';
import { pendingDecisions } from './decisions';
import { signedSchedule } from './receivables';
import type { StageId } from './client';

export type SalesStatus = 'lead' | 'quoting' | 'proposed' | 'signed' | 'lost';
export type ExecStatus = 'not started' | 'design' | 'ordering' | 'production' | 'install' | 'punch list' | 'complete';
export const salesLabel: Record<SalesStatus, string> = { lead: 'Lead', quoting: 'Quoting', proposed: 'Proposal out', signed: 'Signed', lost: 'Lost' };
export const execLabel: Record<ExecStatus, string> = { 'not started': 'Not started', design: 'Final design', ordering: 'Ordering', production: 'In the shop', install: 'Installing', 'punch list': 'Punch list', complete: 'Complete' };

/** Sales status: set by hand, else what the job's records say (signed, a proposal out, quoting). */
export function salesStatusOf(p: Project, stage?: StageId): SalesStatus {
  if (p.salesStatus) return p.salesStatus;
  if (stage === 'notsold') return 'lost';
  if ((p.portal?.status?.signed && !p.portal.status.cancelled) || p.contract) return 'signed';
  if (p.portal?.status?.version) return 'proposed';
  if (stage && stage !== 'quote') return 'signed';
  return p.cabinets.length ? 'quoting' : 'lead';
}
/** Production status: set by hand, else from the stage and the release. */
export function execStatusOf(p: Project, stage?: StageId): ExecStatus {
  if (p.execStatus) return p.execStatus;
  if (stage === 'completed') return 'complete';
  if (stage === 'progress') return 'production';
  if (salesStatusOf(p, stage) === 'signed') return p.release?.released ? 'ordering' : 'design';
  return 'not started';
}

/* ---------- History ---------- */

export type ActivityKind = 'proposal' | 'signed' | 'drawings' | 'approval' | 'decision' | 'change' | 'invoice' | 'payment' | 'revision' | 'release' | 'order' | 'status' | 'note';
export interface Activity { at: number; kind: ActivityKind; text: string }
/** A meaningful event added to the job's history (newest last; the last 500 kept). */
export const logActivity = (p: Project, kind: ActivityKind, text: string, at = Date.now()): Project => ({ ...p, activity: [...(p.activity ?? []), { at, kind, text }].slice(-500) });

/** Events the portal reports that weren't in the job's last copy of its status: signing, approvals, payments, change orders. */
export function portalEvents(prev: import('../portal').JobStatus | undefined, next: import('../portal').JobStatus): Activity[] {
  const out: Activity[] = [];
  if (next.signed && (!prev?.signed || prev.signed.version !== next.signed.version)) out.push({ at: next.signed.at, kind: 'signed', text: `Signed by ${next.signed.name} (version ${next.signed.version})` });
  if (next.cancelled && !prev?.cancelled) out.push({ at: next.cancelled.at, kind: 'signed', text: 'Agreement cancelled by the client' });
  for (const co of next.change_orders ?? []) {
    const was = prev?.change_orders?.find((x) => x.id === co.id);
    if (co.approved && !was?.approved) out.push({ at: co.approved.at, kind: 'change', text: `Change order ${co.number} approved by ${co.approved.name}` });
    if (co.declined && !was?.declined) out.push({ at: co.declined.at, kind: 'change', text: `Change order ${co.number} declined` });
  }
  for (const inv of next.invoices ?? []) {
    const was = prev?.invoices?.find((x) => x.id === inv.id);
    if (!was) out.push({ at: inv.createdAt, kind: 'invoice', text: `${inv.kind === 'deposit' ? 'Deposit' : inv.kind === 'final' ? 'Final' : 'Change order'} invoice for $${Math.round(inv.amount).toLocaleString('en-US')}` });
    const paidNow = inv.amount - inv.balance, paidBefore = was ? was.amount - was.balance : 0;
    if (paidNow > paidBefore + 0.5) out.push({ at: Date.now(), kind: 'payment', text: `$${Math.round(paidNow - paidBefore).toLocaleString('en-US')} paid on the ${inv.kind} invoice` });
  }
  for (const a of next.drawing_approvals ?? []) if (!prev?.drawing_approvals?.some((x) => x.at === a.at)) out.push({ at: a.at, kind: 'approval', text: `Drawings version ${a.version} approved by ${a.name}` });
  return out;
}

/* ---------- Summaries ---------- */

export interface ProjectSummary {
  jobKey: string;
  folderId?: string;
  path?: string;
  stage?: StageId;
  name: string;
  client: string;
  sales: SalesStatus;
  exec: ExecStatus;
  /** The quote's total now, and the signed or contract total. */
  quoteTotal: number;
  soldTotal?: number;
  /** Payments owed as signed (labels and amounts), for the dashboard to set against the portal's invoices. */
  schedule?: { key: string; label: string; amount: number }[];
  portalJobId?: string;
  shopJobId?: string;
  estHours: number;
  /** What release is waiting on, and design problems that block ordering. */
  waiting: string[];
  blocks: number;
  /** Customer decisions still to make, and the earliest deadline. */
  decisions: number;
  nextDeadline?: string;
  fingerprint: string;
  /** Released for production (and not changed since). */
  released: boolean;
  /** For comparing like with like in the history report. */
  category: import('./ledger').JobCategory;
  lastActivity?: Activity;
  /** Sheets of plywood the design cuts (the quote's sheet lines), for the CNC's projected load. */
  sheets?: number;
  /** The lead as the pipeline counts it (source, dates, value, outcome). */
  lead?: Omit<import('./pipeline').LeadRow, 'key' | 'name' | 'inBacklog' | 'hoursLeft' | 'profit'>;
  updatedAt: number;
}

/** A job's summary, from its design (and its folder's stage). */
export function summarize(p: Project, stage?: StageId, at = Date.now()): ProjectSummary {
  const sold = p.portal?.status?.signed && !p.portal.status.cancelled ? p.portal.status.signed.total : p.contract ? contractTotal(p.contract) : undefined;
  const r = priceQuote(p);
  const rel = releaseStatus(p, blocking(designChecks(p), 'orders').length);
  const dec = pendingDecisions(p.decisions ?? []);
  const sig = p.portal?.status?.signed;
  const schedule = sig && !p.portal?.status?.cancelled ? signedSchedule(p, sig.version, sig.total ?? 0, sig.deposit).map((l) => ({ key: l.key, label: l.label, amount: l.amount }))
    : p.contract ? p.contract.schedule.map((s, i) => ({ key: String(i), label: s.label, amount: s.amount })) : undefined;
  return {
    jobKey: jobKeyOf(p), folderId: p.dropbox?.id, path: p.dropbox?.path, stage: stage ?? p.dropbox?.stage,
    name: p.name, client: [p.client?.first, p.client?.last].filter(Boolean).join(' '),
    sales: salesStatusOf(p, stage ?? p.dropbox?.stage), exec: execStatusOf(p, stage ?? p.dropbox?.stage),
    quoteTotal: Math.round(r.total), ...(sold != null ? { soldTotal: sold } : {}), ...(schedule ? { schedule } : {}),
    ...(p.portal?.jobId ? { portalJobId: p.portal.jobId } : {}), ...(p.shopJobId ? { shopJobId: p.shopJobId } : {}),
    estHours: Math.round((r.shopHours + r.installHours) * 10) / 10,
    waiting: rel.ready ? [] : rel.waiting, blocks: blocking(designChecks(p), 'orders').length,
    decisions: dec.length, ...(dec.find((d) => d.deadline) ? { nextDeadline: dec.filter((d) => d.deadline).map((d) => d.deadline!).sort()[0] } : {}),
    fingerprint: designFingerprint(p), released: !!p.release?.released && !releasedChanged(p), category: categoryOf(p), ...(p.activity?.length ? { lastActivity: p.activity[p.activity.length - 1] } : {}),
    sheets: r.materials.filter((l) => / sheets$/.test(l.label)).reduce((t, l) => t + (parseInt(l.detail ?? '', 10) || 0), 0),
    lead: leadOf(p, stage ?? p.dropbox?.stage, Math.round(r.total), sold),
    updatedAt: at,
  };
}

const ymd = (t?: number) => (t ? new Date(t).toISOString().slice(0, 10) : undefined);
/** The lead from the client's record, filled in from what the job shows (the first proposal, the signature, the folder it's in). */
export function leadOf(p: Project, stage: StageId | undefined, quoteTotal: number, sold?: number): NonNullable<ProjectSummary['lead']> {
  const l = p.client?.lead ?? {};
  const firstPub = Object.values(p.portal?.published ?? {}).map((x) => x.at).sort((a, b) => a - b)[0];
  const sales = salesStatusOf(p, stage);
  const outcome = l.outcome ?? (sales === 'signed' ? 'sold' : sales === 'lost' ? 'lost' : 'open');
  const outcomeOn = l.outcomeOn ?? (outcome === 'sold' ? ymd(p.portal?.status?.signed?.at) ?? (/^\d{4}-\d{2}-\d{2}/.test(p.contract?.agreementDate ?? '') ? p.contract!.agreementDate.slice(0, 10) : undefined) : undefined);
  const quoteOn = l.quoteOn ?? ymd(firstPub);
  return {
    source: p.client?.source ?? '', ...(l.projectType ? { projectType: l.projectType } : {}), ...(l.inquiryOn || /^\d{4}-\d{2}-\d{2}$/.test(p.client?.metOn ?? '') ? { inquiryOn: l.inquiryOn || p.client!.metOn } : {}),
    ...(l.qualification ? { qualification: l.qualification } : {}), ...(l.consultation ? { consultation: l.consultation } : {}), ...(quoteOn ? { quoteOn } : {}),
    ...(l.quoteValue ?? (quoteOn && quoteTotal) ? { quoteValue: l.quoteValue ?? quoteTotal } : {}), ...(l.estValue ? { estValue: l.estValue } : {}), ...(l.followUp ? { followUp: l.followUp } : {}),
    outcome, ...(outcomeOn ? { outcomeOn } : {}), ...(l.lostReason ? { lostReason: l.lostReason } : {}), ...(outcome === 'sold' && (sold ?? quoteTotal) ? { revenue: sold ?? quoteTotal } : {}),
    ...presentedFields(p),
  };
}

/* ---------- The dashboard itself ---------- */

export interface DashItem { jobKey?: string; text: string; amount?: number; date?: string; level?: 'warn' | 'info'; /** Where it leads: a tab of the job. */ go?: 'clients' | 'quote' | 'design' | 'drawings' | 'money' | 'job' }
export interface Dashboard {
  pipeline: { count: number; value: number; items: DashItem[] };
  backlog: { count: number; value: number; hours: number; items: DashItem[] };
  remainingHours: number;
  paymentsDue: DashItem[];
  overdue: DashItem[];
  appointments: DashItem[];
  readiness: DashItem[];
  decisions: DashItem[];
  procurement: DashItem[];
  unread: DashItem[];
  tasks: DashItem[];
}

/** Everything the dashboard shows, from the summaries, the portal's job list, the calendar, purchase issues, open to-dos and the clock's hours. */
export function buildDashboard(a: {
  summaries: ProjectSummary[];
  portalJobs: import('../portal').JobStatus[];
  appointments: import('../portal').Appointment[];
  purchaseIssues: { jobKey: string; text: string }[];
  todos: { jobId: string; text: string; done: boolean }[];
  shopJobs: { id: string; estHours: number; status: string }[];
  hoursByJob: Record<string, number>;
  expected: Record<string, Record<string, string>>;
  today: string;
}): Dashboard {
  const live = a.summaries.filter((s) => s.sales !== 'lost' && s.exec !== 'complete');
  const proposed = live.filter((s) => s.sales === 'proposed');
  const signed = live.filter((s) => s.sales === 'signed');
  const left = (s: ProjectSummary) => { const sj = a.shopJobs.find((j) => j.id === s.shopJobId); return Math.max(0, (sj?.estHours ?? s.estHours) - (s.shopJobId ? a.hoursByJob[s.shopJobId] ?? 0 : 0)); };
  const due: DashItem[] = [], overdue: DashItem[] = [];
  for (const s of signed) {
    const pj = a.portalJobs.find((j) => j.job_id === s.portalJobId);
    for (const inv of pj?.invoices ?? []) {
      if (inv.paid || inv.balance <= 0.5) continue;
      const item: DashItem = { jobKey: s.jobKey, text: `${s.name}: ${inv.kind} invoice, $${Math.round(inv.balance).toLocaleString('en-US')} open`, amount: inv.balance, go: 'money' };
      (a.today > new Date(inv.createdAt + 14 * 864e5).toISOString().slice(0, 10) ? overdue : due).push(item);
    }
    // Expected dates set by hand on the Money tab, for payments not yet invoiced
    const set = (s.folderId && a.expected[s.folderId]) || {};
    for (const l of s.schedule ?? []) {
      const d = set[l.key];
      if (!d) continue;
      const item: DashItem = { jobKey: s.jobKey, text: `${s.name}: ${l.label}`, amount: l.amount, date: d, go: 'money' };
      if (d < a.today) overdue.push({ ...item, level: 'warn' }); else if (d <= addDaysIso(a.today, 30)) due.push(item);
    }
  }
  return {
    pipeline: { count: proposed.length, value: proposed.reduce((t, s) => t + s.quoteTotal, 0), items: proposed.map((s) => ({ jobKey: s.jobKey, text: `${s.name}: proposal out`, amount: s.quoteTotal, go: 'clients' })) },
    backlog: { count: signed.length, value: signed.reduce((t, s) => t + (s.soldTotal ?? s.quoteTotal), 0), hours: signed.reduce((t, s) => t + left(s), 0), items: signed.map((s) => ({ jobKey: s.jobKey, text: `${s.name}: ${execLabel[s.exec]}`, amount: s.soldTotal ?? s.quoteTotal, go: 'job' })) },
    remainingHours: signed.reduce((t, s) => t + left(s), 0),
    paymentsDue: due.sort((x, y) => (x.date ?? '').localeCompare(y.date ?? '')),
    overdue,
    appointments: a.appointments.filter((x) => x.start.slice(0, 10) >= a.today && x.start.slice(0, 10) <= addDaysIso(a.today, 14)).sort((x, y) => x.start.localeCompare(y.start)).map((x) => ({ jobKey: a.summaries.find((s) => s.folderId && x.folder?.id === s.folderId)?.jobKey, text: `${x.kind[0].toUpperCase()}${x.kind.slice(1)}: ${x.who}${x.location ? `, ${x.location}` : ''}`, date: x.start.slice(0, 10), go: 'clients' as const })),
    readiness: signed.filter((s) => s.waiting.length || s.blocks).map((s) => ({ jobKey: s.jobKey, text: `${s.name}: waiting on ${[...s.waiting, ...(s.blocks && !s.waiting.some((w) => /design problem/.test(w)) ? [`${s.blocks} design problem${s.blocks > 1 ? 's' : ''}`] : [])].join(', ')}`, level: 'warn' as const, go: 'design' as const })),
    decisions: live.filter((s) => s.decisions > 0).map((s) => ({ jobKey: s.jobKey, text: `${s.name}: ${s.decisions} decision${s.decisions > 1 ? 's' : ''} for the client`, date: s.nextDeadline, level: s.nextDeadline && s.nextDeadline < a.today ? 'warn' as const : undefined, go: 'clients' as const })),
    procurement: a.purchaseIssues.map((x) => ({ jobKey: x.jobKey, text: x.text, level: 'warn' as const, go: 'job' as const })),
    unread: a.portalJobs.filter((j) => (j.unread ?? 0) > 0).map((j) => ({ jobKey: a.summaries.find((s) => s.portalJobId === j.job_id)?.jobKey, text: `${j.project}: ${j.unread} new message${j.unread === 1 ? '' : 's'}`, go: 'clients' as const })),
    tasks: a.todos.filter((t) => !t.done).slice(0, 30).map((t) => ({ jobKey: a.summaries.find((s) => s.shopJobId === t.jobId)?.jobKey, text: t.text, go: 'job' as const })),
  };
}
const addDaysIso = (s: string, n: number) => { const d = new Date(`${s}T12:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/** How the job was presented, for the pipeline (presentation.ts keeps the log). */
function presentedFields(p: Project) {
  const ps = presentedSummary(p);
  const viewed = (p.portal?.status?.views ?? 0) > 0;
  return { ...(ps.presented ? { presented: ps.presented, alternativesShown: ps.alternatives, optionsOffered: ps.options, threeD: ps.threeD } : {}), ...(viewed ? { viewed } : {}) };
}
