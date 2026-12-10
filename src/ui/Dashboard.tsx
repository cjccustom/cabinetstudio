// The business dashboard: proposals out, sold work and the hours left in it, payments due and overdue,
// the next two weeks' appointments, jobs waiting on something, client decisions, purchasing problems,
// unread messages and open to-dos. It reads the jobs' summaries (kept up to date as each job is saved),
// the portal's job list and the calendar: it never opens every design. "Refresh from Dropbox" rebuilds
// the summaries from the saved designs when asked, and says when it last did. Each item opens its job.
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { useStore } from '../store';
import { buildDashboard, summarize, type DashItem, type Dashboard } from '../model/dashboard';
import { purchaseIssues } from '../model/procurement';
import { listAppointments, listJobs, type Appointment, type JobStatus } from '../portal';
import { listClients, readFile, type DbxEntry } from '../dropbox';
import { normalize } from '../store';
import type { Project } from '../model/types';
import type { StageId } from '../model/client';
import { saveSummary, startShop, useShop } from '../shop/shop';
import { openFolder } from './Clients';
import { Section } from './fields';
import { payables } from '../model/ledger';
import { pipelineReport } from '../model/pipeline';
import { cncProjection, ownerHoursLeft, ownerOf, timeBreakdown } from '../model/ownerTime';
import { priceOrder } from '../model/production';
import { jobHours } from '../shop/shop';
import { pipelineTarget, useLeadRows } from './Business';
import { useDayCheck } from './DayCheck';

const DESIGN_FILE = 'Cabinet Studio design.json';
/** The stages a dashboard covers: everything not finished or lost. */
const LIVE: StageId[] = ['quote', 'sold', 'progress', 'tm'];
const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const today = () => new Date().toISOString().slice(0, 10);
const SECTIONS: { id: keyof Dashboard; label: string }[] = [
  { id: 'overdue', label: 'Overdue payments' }, { id: 'paymentsDue', label: 'Payments due (30 days)' }, { id: 'readiness', label: 'Jobs waiting on something' },
  { id: 'decisions', label: 'Client decisions' }, { id: 'procurement', label: 'Purchasing' }, { id: 'appointments', label: 'Next two weeks' },
  { id: 'unread', label: 'New messages' }, { id: 'tasks', label: 'To-dos' },
];
const HIDE_KEY = 'cabinet-studio.dash.hidden.v1';

export const useLive = create<{ jobs: JobStatus[]; appts: Appointment[]; at: number; busy: string; error: string; set: (p: Partial<{ jobs: JobStatus[]; appts: Appointment[]; at: number; busy: string; error: string }>) => void }>((set) => ({ jobs: [], appts: [], at: 0, busy: '', error: '', set: (p) => set(p) }));

/** The portal's jobs and the calendar: one call each. */
export async function loadLive() {
  const s = useLive.getState();
  s.set({ busy: 'Checking the portal and the calendar…', error: '' });
  const [jobs, appts] = await Promise.all([listJobs().catch(() => null), listAppointments(new Date(Date.now() - 864e5).toISOString()).catch(() => null)]);
  useLive.getState().set({ jobs: jobs ?? [], appts: appts ?? [], at: Date.now(), busy: '', error: jobs == null ? 'The portal didn’t answer: payments and messages may be out of date.' : '' });
}

/** Rebuild every live job's summary from its saved design (on purpose: it reads each design). */
async function refreshSummaries(onStep: (t: string) => void): Promise<number> {
  const folders = await listClients();
  const list = LIVE.flatMap((st) => (folders[st] ?? []).map((f) => ({ f, st })));
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const { f, st } = list[i];
    onStep(`Reading ${i + 1} of ${list.length}: ${f.name}`);
    try {
      const text = await readFile(`${f.path}/${DESIGN_FILE}`);
      if (!text) continue;
      const p = normalize(JSON.parse(text) as Project);
      await saveSummary(summarize({ ...p, dropbox: { ...p.dropbox, id: f.id, path: f.path, stage: st } }, st));
      n++;
    } catch { /* one unreadable design doesn't stop the rest */ }
  }
  return n;
}

export function DashSide() {
  const shop = useShop();
  const live = useLive();
  const [msg, setMsg] = useState('');
  const [hidden, setHidden] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(HIDE_KEY) ?? '[]') as string[]; } catch { return []; } });
  useEffect(() => { void startShop(); if (!useLive.getState().at && !useLive.getState().busy) void loadLive(); }, []);
  const sums = Object.values(shop.summaries);
  const oldest = sums.length ? Math.min(...sums.map((s) => s.updatedAt)) : 0;
  const toggle = (id: string) => setHidden((h) => { const n = h.includes(id) ? h.filter((x) => x !== id) : [...h, id]; try { localStorage.setItem(HIDE_KEY, JSON.stringify(n)); } catch { /* this device only */ } window.dispatchEvent(new Event('dash-hidden')); return n; });
  return (
    <aside className="sidebar">
      <div className="side-body">
        <Section title="Up to date?">
          <p className="hint">{sums.length} jobs summarized{oldest ? `; the oldest summary is from ${new Date(oldest).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}. Each job’s summary updates when it’s saved to Dropbox.</p>
          <p className="hint">Portal and calendar {live.at ? `checked ${new Date(live.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : 'not checked yet'}.</p>
          {live.error && <p className="warn">{live.error}</p>}
          <div className="order-actions">
            <button className="mini" disabled={!!live.busy} onClick={() => void loadLive()}>Check the portal</button>
            <button className="mini" disabled={!!live.busy} onClick={async () => { useLive.getState().set({ busy: 'Reading the designs…' }); try { const n = await refreshSummaries((t) => useLive.getState().set({ busy: t })); setMsg(`Summaries rebuilt from ${n} saved designs.`); } catch (e) { setMsg((e as Error).message); } finally { useLive.getState().set({ busy: '' }); } }}>Refresh from Dropbox</button>
          </div>
          {live.busy && <p className="hint">{live.busy}</p>}
          {msg && <p className="hint">{msg}</p>}
        </Section>
        <Section title="Show">
          <div className="checks">{SECTIONS.map((x) => <label key={x.id}><input type="checkbox" checked={!hidden.includes(x.id)} onChange={() => toggle(x.id)} /> {x.label}</label>)}</div>
        </Section>
      </div>
    </aside>
  );
}

export function DashMain() {
  const shop = useShop();
  const live = useLive();
  const setMode = useStore((s) => s.setMode);
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => { const read = () => { try { setHidden(JSON.parse(localStorage.getItem(HIDE_KEY) ?? '[]') as string[]); } catch { setHidden([]); } }; read(); window.addEventListener('dash-hidden', read); return () => window.removeEventListener('dash-hidden', read); }, []);
  const summaries = useMemo(() => Object.values(shop.summaries), [shop.summaries]);
  const d = useMemo(() => {
    const fps = Object.fromEntries(summaries.map((s) => [s.jobKey, s.fingerprint]));
    const hours: Record<string, number> = {};
    for (const e of Object.values(shop.entries)) hours[e.jobId] = (hours[e.jobId] ?? 0) + (e.end - e.start) / 3600e3;
    return buildDashboard({ summaries, portalJobs: live.jobs, appointments: live.appts, purchaseIssues: purchaseIssues(Object.values(shop.purchases), fps, today()), todos: Object.values(shop.todos), shopJobs: Object.values(shop.jobs), hoursByJob: hours, expected: shop.expected, today: today() });
  }, [summaries, live.jobs, live.appts, shop.purchases, shop.todos, shop.jobs, shop.entries, shop.expected]);
  const open = (it: DashItem) => {
    const s = summaries.find((x) => x.jobKey === it.jobKey);
    if (!s?.folderId || !s.path) { if (it.go) setMode(it.go); return; }
    const f: DbxEntry = { id: s.folderId, path: s.path, name: s.path.slice(s.path.lastIndexOf('/') + 1), type: 'folder' };
    void openFolder(f, s.stage ?? 'quote').then(() => setMode(it.go ?? 'clients'));
  };
  const list = (items: DashItem[]) => items.length ? <ul className="dash-list">{items.map((it, i) => <li key={i} className={it.level === 'warn' ? 'warn-text' : ''}><button className="link-btn" onClick={() => open(it)}>{it.text}</button>{it.amount != null ? <span className="num"> {money(it.amount)}</span> : null}{it.date ? <span className="muted"> {it.date}</span> : null}</li>)}</ul> : <p className="hint">Nothing.</p>;
  return (
    <main className="stage job-stage dash-stage">
      <h2>Dashboard</h2>
      <div className="dash-cards">
        <div className="qs-card"><span className="qs-label">Proposals out</span><span className="qs-num">{money(d.pipeline.value)}</span><span className="muted">{d.pipeline.count} job{d.pipeline.count === 1 ? '' : 's'}</span></div>
        <div className="qs-card"><span className="qs-label">Sold, not finished</span><span className="qs-num">{money(d.backlog.value)}</span><span className="muted">{d.backlog.count} jobs</span></div>
        <div className="qs-card"><span className="qs-label">Labor left in sold work</span><span className="qs-num">{Math.round(d.remainingHours)} h</span><span className="muted">estimate less hours on the clock</span></div>
        <div className="qs-card"><span className="qs-label">Payments due and overdue</span><span className="qs-num">{money([...d.paymentsDue, ...d.overdue].reduce((t, x) => t + (x.amount ?? 0), 0))}</span><span className="muted">{d.overdue.length} overdue</span></div>
      </div>
      <OwnerCards due={d.paymentsDue.reduce((t, x) => t + (x.amount ?? 0), 0)} />
      {!summaries.length && <p className="hint">No job summaries yet: they appear as jobs are saved to Dropbox, or press Refresh from Dropbox on the left to read every live job now.</p>}
      <div className="dash-grid">
        {SECTIONS.filter((x) => !hidden.includes(x.id)).map((x) => <section key={x.id} className="dash-sec"><h3>{x.label}</h3>{list(d[x.id] as DashItem[])}</section>)}
        <section className="dash-sec"><h3>Proposals out</h3>{list(d.pipeline.items)}</section>
        <section className="dash-sec"><h3>Sold work</h3>{list(d.backlog.items)}</section>
      </div>
    </main>
  );
}

/** The one-person view: cash, money in and out, the owner's hours and the CNC's, and whether sales are keeping up. */
function OwnerCards({ due }: { due: number }) {
  const shop = useShop();
  const rows = useLeadRows();
  const setMode = useStore((s) => s.setMode);
  const o = ownerOf(shop.owner);
  const t = today();
  const in30 = (() => { const x = new Date(`${t}T12:00`); x.setDate(x.getDate() + 30); return x.toISOString().slice(0, 10); })();
  const out = payables(Object.values(shop.purchases), Object.values(shop.expenses), t).filter((x) => x.due <= in30).reduce((s, x) => s + x.amount, 0);
  const recent = timeBreakdown(Object.values(shop.entries), Object.values(shop.runs), Date.now() - 28 * 864e5, Date.now(), o);
  const active = Object.values(shop.jobs).filter((j) => j.status === 'active');
  const openOrders = Object.values(shop.orders).filter((x) => ['ordered', 'cutting'].includes(x.status));
  const planned = active.reduce((s, j) => s + Math.max(0, j.estHours - jobHours(j.id, shop).total), 0) + openOrders.reduce((s, x) => s + priceOrder(x, o.attendedShare).ownerHours, 0);
  const left = ownerHoursLeft(o, 4, planned, recent);
  const sheets = Object.values(shop.summaries).filter((s) => s.sales === 'signed' && !['complete', 'install', 'punch list'].includes(s.exec)).reduce((s, x) => s + (x.sheets ?? 0), 0) + openOrders.reduce((s, x) => s + priceOrder(x).sheets, 0);
  const cnc = cncProjection(sheets, 4, o);
  const target = pipelineTarget(shop);
  const pr = pipelineReport(rows, t, { target: target?.value, productionHoursPerWeek: left.perWeek });
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const yesterday = useDayCheck(d0.getTime() - 864e5), todayCheck = useDayCheck(d0.getTime());
  const toCheck = yesterday.issues.length + todayCheck.issues.filter((x) => x.kind !== 'gap').length;
  return (
    <>
      <div className="dash-cards">
        <div className="qs-card"><span className="qs-label">Cash on hand</span><span className="qs-num">{o.cash ? money(o.cash.amount) : '—'}</span><span className="muted">{o.cash ? `as of ${o.cash.asOf}` : 'type it in under Planning & books'}</span></div>
        <div className="qs-card"><span className="qs-label">Coming in · going out (30 days)</span><span className="qs-num">{money(due)} · {money(out)}</span><span className="muted">payments due · orders and bills committed</span></div>
        <div className="qs-card"><span className="qs-label">Your production hours left (4 wk)</span><span className={`qs-num${left.left < 0 ? ' warn-text' : ''}`}>{Math.round(left.left)} h</span><span className="muted">{Math.round(left.available)} available, {Math.round(left.planned)} sold</span></div>
        <div className="qs-card"><span className="qs-label">CNC load (4 wk)</span><span className="qs-num">{Math.round(cnc.utilization * 100)}%</span><span className="muted">{sheets} sheets in sold work</span></div>
      </div>
      {toCheck > 0 && <p className="hint"><button className="link-btn" onClick={() => { try { localStorage.setItem('cabinet-studio.biz.part.v1', 'time'); } catch { /* fine */ } setMode('biz'); }}>Time to check: {toCheck} thing{toCheck === 1 ? '' : 's'} from yesterday and today (missing time, detected time to confirm, a forgotten timer)</button></p>}
      {pr.warnings.length > 0 && <ul className="qa-list">{pr.warnings.map((w, i) => <li key={i} className="qa-block"><button className="link-btn" onClick={() => setMode('biz')}>{w}</button></li>)}</ul>}
    </>
  );
}
