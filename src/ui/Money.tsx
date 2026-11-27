// The Money tab: what's coming in from every sold job (and, later, what's going out). Reads each job's
// saved design from the Sold Jobs and In Progress folders, the portal's signed jobs and invoices, and
// the calendar, then lists every payment: received, invoiced and waiting, or still to come with when
// it's expected. Expected dates set here are kept in the shop's shared data, never in the designs.
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { useStore, normalize } from '../store';
import type { Project } from '../model/types';
import { listClients, readFile, type DbxEntry } from '../dropbox';
import { stages, type StageId } from '../model/client';
import { listAppointments, listJobs, type Appointment, type JobStatus } from '../portal';
import { byMonth, receivablesFor, type RecJob, type RecLine } from '../model/receivables';
import { setCustomDrawings } from '../model/moldings';
import { saveExpected, startShop, useShop } from '../shop/shop';
import { cashFlow, payables } from '../model/ledger';
import { openFolder } from './Clients';
import { Section } from './fields';

const DESIGN_FILE = 'Cabinet Studio design.json';
/** The stages whose jobs owe money: sold and not started, and under way. */
const OWING: StageId[] = ['sold', 'progress'];

interface Loaded { folder: DbxEntry & { stage: StageId }; project: Project | null; portal?: JobStatus }
const useMoney = create<{ loaded: Loaded[] | null; appts: Appointment[]; busy: string; error: string; at: number; set: (p: Partial<{ loaded: Loaded[] | null; appts: Appointment[]; busy: string; error: string; at: number }>) => void }>((set) => ({
  loaded: null, appts: [], busy: '', error: '', at: 0, set: (p) => set(p),
}));

const money = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(Math.round(v)).toLocaleString('en-US')}`;
const monthName = (k: string) => (k === 'now' ? 'Invoiced, waiting' : k === '' ? 'Not scheduled yet' : new Date(`${k}-15T12:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
const day = (s?: string) => (s ? new Date(`${s}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Read every owing job's design, the portal's jobs and the calendar. */
export async function loadMoney() {
  const m = useMoney.getState();
  m.set({ busy: 'Reading the Sold Jobs and In Progress folders…', error: '' });
  try {
    const folders = await listClients();
    const list = OWING.flatMap((s) => (folders[s] ?? []).map((f) => ({ ...f, stage: s })));
    const [jobs, appts] = await Promise.all([
      listJobs().catch(() => [] as JobStatus[]),
      listAppointments(new Date(Date.now() - 120 * 864e5).toISOString()).catch(() => [] as Appointment[]),
    ]);
    const loaded: Loaded[] = [];
    // A few at a time, so Dropbox isn't asked for everything at once
    for (let i = 0; i < list.length; i += 4) {
      m.set({ busy: `Reading job ${Math.min(i + 4, list.length)} of ${list.length}…` });
      loaded.push(...(await Promise.all(list.slice(i, i + 4).map(async (folder) => {
        let project: Project | null = null;
        try { const t = await readFile(`${folder.path}/${DESIGN_FILE}`); project = t ? normalize(JSON.parse(t) as Project) : null; } catch { project = null; }
        const portal = jobs.find((j) => j.job_id === project?.portal?.jobId);
        return { folder, project, portal };
      }))));
    }
    m.set({ loaded, appts, busy: '', at: Date.now() });
  } catch (e) {
    m.set({ busy: '', error: (e as Error).message || 'Couldn’t read the jobs.' });
  }
}

/** The receivables, worked out with each job's own moulding drawings in place (its schedule can depend on its pricing). */
function useReceivables(): RecJob[] {
  const { loaded, appts } = useMoney();
  const expected = useShop((s) => s.expected);
  const open = useStore((s) => s.project.profiles);
  return useMemo(() => {
    if (!loaded) return [];
    const out = loaded.map(({ folder, project, portal }) => {
      if (project) setCustomDrawings(project.profiles);
      const mine = appts.filter((a) => a.folder?.id === folder.id || (!!portal && a.jobId === portal.job_id));
      return receivablesFor({ id: folder.id, name: folder.name, path: folder.path, stage: folder.stage }, project, portal, mine, expected[folder.id]);
    });
    setCustomDrawings(open);
    return out;
  }, [loaded, appts, expected, open]);
}

export function MoneySide() {
  useEffect(() => { void startShop(); if (!useMoney.getState().loaded && !useMoney.getState().busy) void loadMoney(); }, []);
  const { busy, error, at } = useMoney();
  const jobs = useReceivables();
  const months = byMonth(jobs);
  const total = jobs.reduce((t, j) => t + j.total, 0), got = jobs.reduce((t, j) => t + j.received, 0);
  return (
    <aside className="sidebar">
      <div className="side-body">
        <Section title="Coming in" aside={<button className="mini" onClick={() => void loadMoney()} disabled={!!busy}>Refresh</button>}>
          {busy && <p className="hint" role="status">{busy}</p>}
          {error && <p className="warn" role="status">{error}</p>}
          {at > 0 && (
            <>
              <table className="money-sum">
                <tbody>
                  <tr><td>Sold, not finished</td><td className="num">{money(total)}</td></tr>
                  <tr><td>Received so far</td><td className="num">{money(got)}</td></tr>
                  <tr className="strong"><td>Still to come in</td><td className="num">{money(total - got)}</td></tr>
                </tbody>
              </table>
              <h4>By month</h4>
              <table className="money-sum">
                <tbody>
                  {months.map((m) => <tr key={m.month}><td>{monthName(m.month)}</td><td className="num">{money(m.amount)}</td></tr>)}
                  {!months.length && <tr><td className="muted">Nothing outstanding</td><td /></tr>}
                </tbody>
              </table>
              <p className="hint">From the jobs in Sold Jobs and In Progress. A payment tied to the install takes the install date from your calendar; set any other date in the list. Updated {new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.</p>
            </>
          )}
        </Section>
        <GoingOut />
      </div>
    </aside>
  );
}

function Row({ job, line, past }: { job: RecJob; line: RecLine; past: boolean }) {
  const [date, setDate] = useState(line.expected ?? '');
  useEffect(() => setDate(line.expected ?? ''), [line.expected]);
  const left = line.amount - (line.partial ?? 0);
  return (
    <tr className={line.status === 'received' ? 'muted' : ''}>
      <td>{line.label}{line.partial ? <span className="muted"> ({money(line.partial)} in)</span> : null}</td>
      <td className="num">{money(line.status === 'received' ? line.amount : left)}</td>
      <td>
        {line.status === 'received' ? <>Received{line.on ? ` ${day(line.on)}` : ''}</>
          : line.status === 'invoiced' ? <b>Invoiced, waiting</b>
            : (
              <span className="money-when">
                <input type="date" aria-label={`When ${line.label} for ${job.name} is expected`} value={date}
                  onChange={(e) => setDate(e.target.value)}
                  onBlur={() => { if (date !== (line.expectedFrom === 'set' ? line.expected ?? '' : '')) void saveExpected(job.folderId, line.key, date); }} />
                {line.expectedFrom && line.expectedFrom !== 'set' && <span className="muted"> from the {line.expectedFrom} date</span>}
                {past && <span className="warn"> past</span>}
              </span>
            )}
      </td>
    </tr>
  );
}

/** Orders placed and not yet paid for, and bills owed: from the jobs' purchase records and expenses. */
function GoingOut() {
  const shop = useShop();
  const list = useMemo(() => payables(Object.values(shop.purchases), Object.values(shop.expenses), today()), [shop.purchases, shop.expenses]);
  return (
    <Section title="Going out">
      {list.length ? (
        <table className="money-sum"><tbody>
          {list.slice(0, 20).map((x, i) => <tr key={i} className={x.due < today() ? 'warn-text' : ''}><td>{x.jobName ? `${x.jobName}: ` : ''}{x.what}<div className="muted">{x.basis === 'committed' ? 'ordered, not paid' : 'bill owed'}, due {day(x.due)}</div></td><td className="num">{money(x.amount)}</td></tr>)}
          <tr className="strong"><td>Total</td><td className="num">{money(list.reduce((t, x) => t + x.amount, 0))}</td></tr>
        </tbody></table>
      ) : <p className="hint">Nothing owed: orders placed and bills entered on a job’s Clients page (Purchases, Expenses) show here until they’re paid.</p>}
    </Section>
  );
}

/** Month by month: money in (received and expected) and out (paid, and ordered or owed). */
function CashFlow() {
  const shop = useShop();
  const jobs = useReceivables();
  const rows = useMemo(() => {
    const received = jobs.flatMap((j) => j.lines.filter((l) => l.status === 'received' && l.on).map((l) => ({ amount: l.amount, on: l.on! })));
    const expectedIn = byMonth(jobs).map((m) => ({ amount: m.amount, month: m.month }));
    const paid = Object.values(shop.expenses).filter((e) => e.date).map((e) => ({ amount: e.amount, on: e.date! }));
    return cashFlow({ received, expectedIn, paid, payables: payables(Object.values(shop.purchases), Object.values(shop.expenses), today()) }, today()).filter((m) => m.month >= today().slice(0, 7) || m.inActual || m.outActual);
  }, [jobs, shop.expenses, shop.purchases]);
  if (!rows.length) return null;
  let run = 0;
  return (
    <section className="money-job">
      <h3>Cash flow</h3>
      <table className="money-table">
        <thead><tr><th>Month</th><th className="num">In, received</th><th className="num">In, expected</th><th className="num">Out, paid</th><th className="num">Out, ordered or owed</th><th className="num">Net</th><th className="num">Running</th></tr></thead>
        <tbody>{rows.map((m) => { run += m.net; return <tr key={m.month}><td>{monthName(m.month)}</td><td className="num">{money(m.inActual)}</td><td className="num">{money(m.inExpected)}</td><td className="num">{money(m.outActual)}</td><td className="num">{money(m.outCommitted)}</td><td className="num">{money(m.net)}</td><td className="num">{money(run)}</td></tr>; })}</tbody>
      </table>
      <p className="hint">Expected money in comes from the receivables above (signed schedules and approved change orders); money out from the jobs’ purchases and expenses. QuickBooks stays the books of record.</p>
    </section>
  );
}

export function MoneyMain() {
  const jobs = useReceivables();
  const { loaded, busy, error } = useMoney();
  const now = today();
  const owing = jobs.filter((j) => j.lines.some((l) => l.status !== 'received') || j.source === 'none');
  const open = (j: RecJob) => {
    const l = loaded?.find((x) => x.folder.id === j.folderId);
    if (l) { useStore.getState().setMode('clients'); void openFolder(l.folder, l.folder.stage); }
  };
  return (
    <main className="stage job-stage money-stage">
      <h2>Receivables</h2>
      {!loaded && (busy ? <p className="hint">Reading the jobs…</p> : error ? <p className="hint">Couldn’t read the jobs: see the note on the left, then Refresh.</p> : null)}
      {loaded && !owing.length && <p className="hint">Nothing outstanding on the jobs in Sold Jobs and In Progress.</p>}
      {owing.map((j) => {
        const left = j.total - j.received;
        return (
          <section key={j.folderId} className="money-job">
            <div className="money-head">
              <h3><button className="link-btn" onClick={() => open(j)}>{j.name}</button> <span className="muted">{stages.find((s) => s.id === j.stage)?.folder}</span></h3>
              {j.source !== 'none' && <span>{money(j.total)} · received {money(j.received)} · <b>{money(left)} to come</b></span>}
            </div>
            {j.note ? <p className="hint">{j.note} Open the job to bring in its contract or publish its proposal.</p> : (
              <table className="money-table">
                <thead><tr><th>Payment</th><th className="num">Amount</th><th>When</th></tr></thead>
                <tbody>{j.lines.map((l) => <Row key={l.key} job={j} line={l} past={l.status === 'upcoming' && !!l.expected && l.expected < now} />)}</tbody>
              </table>
            )}
            <p className="hint">{j.source === 'contract' ? 'From the contract: record a payment on the job’s Clients page.' : j.source === 'portal' ? 'From the signed proposal and the portal’s invoices.' : ''}</p>
          </section>
        );
      })}
      <CashFlow />
    </main>
  );
}
