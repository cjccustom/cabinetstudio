// Checking a day's time, quickly: the day in order (entries, detected desk time, appointments,
// confirmed arrivals and departures, the CNC), what needs a look, and one-tap fixes: confirm detected
// time, assign entries to a project or activity in bulk, fill a gap, settle an overlap, clock out a
// forgotten timer at the right time.
import { useEffect, useMemo, useState } from 'react';
import { useShop, saveEntry, stopTimer, type Entry } from '../shop/shop';
import { SHOP_JOB, activitiesNow, activityLabel, assignPortal } from '../shop/clockSync';
import { checkDay, type Issue } from '../model/reconcile';
import { loadLive, useLive } from './Dashboard';
import { uid } from '../model/defaults';
import { Section } from './fields';

const tod = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dur = (ms: number) => { const m = Math.round(ms / 6e4); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
const startOf = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };

export function useDayCheck(day: number) {
  const shop = useShop();
  const live = useLive();
  return useMemo(() => checkDay({
    entries: Object.values(shop.entries), timer: shop.timer,
    appointments: live.appts.filter((a) => !(a as { cancelled?: boolean }).cancelled).map((a) => ({ id: a.id, kind: a.kind, start: Date.parse(a.start), end: Date.parse(a.start) + (a.minutes || 60) * 6e4, who: a.who })),
    presence: (shop.clock.presence ?? []).map((p) => ({ kind: p.kind, place: p.place, at: p.at })),
    runs: Object.values(shop.runs), dayStart: day, dayEnd: day + 864e5, now: Date.now(),
    projectActivities: new Set(activitiesNow().filter((a) => a.project).map((a) => a.id)), shopJob: SHOP_JOB,
    maxHours: shop.clock.state?.settings.maxHours ?? 10,
  }), [shop.entries, shop.timer, shop.runs, shop.clock, live.appts, day]);
}

export function DayCheck() {
  const shop = useShop();
  const [day, setDay] = useState(() => startOf(new Date()));
  const [sel, setSel] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => { if (!useLive.getState().at && !useLive.getState().busy) void loadLive(); }, []);
  const d = useDayCheck(day);
  const portal = shop.clock.authority === 'portal';
  const jobs = Object.values(shop.jobs).filter((j) => j.status === 'active');
  const name = (id: string) => (id === SHOP_JOB ? 'Shop and business' : shop.jobs[id]?.name ?? 'Project');
  const acts = activitiesNow().filter((a) => a.kind !== 'machine' && a.kind !== 'break');
  /** Change several entries: on the portal in one go; otherwise one at a time. */
  const assign = async (ids: string[], patch: { jobId?: string; phase?: string; status?: Entry['status'] }) => {
    try {
      if (!ids.length) return;
      if (portal) await assignPortal(ids, { ...(patch.jobId ? { jobId: patch.jobId } : {}), ...(patch.phase ? { activity: patch.phase } : {}), ...(patch.status ? { status: patch.status } : {}) });
      else for (const id of ids) { const e = shop.entries[id]; if (e) { const n: Entry = { ...e, ...patch }; if (patch.status === 'confirmed') delete n.review; await saveEntry(n, 'trim'); } }
      setSel([]); setMsg(`${ids.length} changed.`);
    } catch (e) { setMsg((e as Error).message); }
  };
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <Section title="Check a day" aside={<span className="order-actions"><button className="mini" onClick={() => setDay(day - 864e5)}>←</button><input type="date" value={new Date(day).toLocaleDateString('en-CA')} onChange={(e) => e.target.value && setDay(startOf(new Date(`${e.target.value}T12:00`)))} /><button className="mini" disabled={day + 864e5 > Date.now()} onClick={() => setDay(day + 864e5)}>→</button></span>}>
      <div className="dash-cards">
        <div className="qs-card"><span className="qs-label">On the clock</span><span className="qs-num">{(d.hours.confirmed + d.hours.estimated + d.hours.provisional + d.hours.running).toFixed(1)} h</span><span className="muted">{d.hours.confirmed.toFixed(1)} confirmed · {d.hours.estimated.toFixed(1)} estimated · {d.hours.provisional.toFixed(1)} detected</span></div>
        <div className="qs-card"><span className="qs-label">Not accounted for</span><span className={`qs-num${d.hours.gaps > 0.5 ? ' warn-text' : ''}`}>{d.hours.gaps.toFixed(1)} h</span><span className="muted">{d.workingFrom ? `working ${tod(d.workingFrom)}–${tod(d.workingTo!)}` : 'nothing yet'}</span></div>
        <div className="qs-card"><span className="qs-label">Complete</span><span className="qs-num">{Math.round(d.completeness * 100)}%</span><span className="muted">{d.issues.length} to look at</span></div>
        <div className="qs-card"><span className="qs-label">CNC ran</span><span className="qs-num">{d.hours.machine.toFixed(1)} h</span><span className="muted">apart from your time</span></div>
      </div>
      {d.issues.length > 0 && <ul className="qa-list">{d.issues.map((x, i) => <IssueRow key={i} x={x} onAssign={assign} name={name} jobs={jobs} acts={acts} />)}</ul>}
      {msg && <p className="hint">{msg}</p>}
      <table className="doc-table day-table">
        <tbody>{d.items.map((it, i) => it.type === 'entry' ? (
          <tr key={it.e.id} className={it.e.status === 'provisional' ? 'muted' : ''}>
            <td><input type="checkbox" checked={sel.includes(it.e.id)} onChange={() => toggle(it.e.id)} aria-label="Select" /></td>
            <td className="num">{tod(it.e.start)}–{tod(it.e.end)}</td>
            <td>{activityLabel(String(it.e.phase))}</td><td>{name(it.e.jobId)}{it.e.note ? <span className="muted"> · {it.e.note}</span> : null}</td>
            <td className="num">{dur(it.e.end - it.e.start)}</td>
            <td>{it.e.status === 'provisional' ? 'detected' : it.e.status === 'estimated' ? 'estimated' : ''}{it.e.review ? ' · check' : ''}{it.e.source && it.e.source !== 'desktop' && it.e.source !== 'import' ? ` · ${it.e.source}` : ''}</td>
          </tr>
        ) : it.type === 'timer' ? (
          <tr key="timer"><td /><td className="num">{tod(it.start)}–now</td><td>{activityLabel(it.phase)}</td><td>{name(it.jobId)}</td><td className="num">{dur(Date.now() - it.start)}</td><td>running</td></tr>
        ) : it.type === 'appointment' ? (
          <tr key={`a${i}`} className="muted"><td /><td className="num">{tod(it.a.start)}</td><td colSpan={4}>Calendar: {it.a.kind}{it.a.who ? `, ${it.a.who}` : ''}</td></tr>
        ) : it.type === 'presence' ? (
          <tr key={`p${i}`} className="muted"><td /><td className="num">{tod(it.p.at)}</td><td colSpan={4}>{it.p.kind === 'arrive' ? 'Arrived at' : 'Left'} {it.p.place === 'shop' ? 'the shop' : 'the jobsite'}</td></tr>
        ) : (
          <tr key={`r${i}`} className="muted"><td /><td className="num">{tod(it.r.start)}–{tod(it.r.end)}</td><td colSpan={3}>CNC ran{it.r.attended ? ' (attended)' : ''}</td><td className="num">{dur(it.r.end - it.r.start)}</td></tr>
        ))}</tbody>
      </table>
      {sel.length > 0 && (
        <div className="order-actions">
          <span>{sel.length} selected:</span>
          <button className="mini" onClick={() => void assign(sel, { status: 'confirmed' })}>Confirm</button>
          <select value="" onChange={(e) => e.target.value && void assign(sel, { jobId: e.target.value })}><option value="">Assign to project…</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}<option value={SHOP_JOB}>Shop and business</option></select>
          <select value="" onChange={(e) => e.target.value && void assign(sel, { phase: e.target.value })}><option value="">Change activity…</option>{acts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
        </div>
      )}
      {!d.items.length && <p className="hint">Nothing on the clock this day.</p>}
    </Section>
  );
}

function IssueRow({ x, onAssign, name, jobs, acts }: { x: Issue; onAssign: (ids: string[], p: { jobId?: string; phase?: string; status?: Entry['status'] }) => Promise<void>; name: (id: string) => string; jobs: { id: string; name: string }[]; acts: { id: string; label: string }[] }) {
  const [fill, setFill] = useState({ jobId: jobs[0]?.id ?? SHOP_JOB, phase: 'Casework' });
  const [at, setAt] = useState(() => new Date(Math.min(Date.now(), x.start + 8 * 36e5)).toTimeString().slice(0, 5));
  const shop = useShop();
  void name;
  return (
    <li className={x.kind === 'gap' || x.kind === 'unconfirmed' ? '' : 'qa-block'}>
      {x.text}{' '}
      {x.kind === 'unconfirmed' && <button className="mini" onClick={() => void onAssign(x.ids, { status: 'confirmed' })}>Confirm them all</button>}
      {x.kind === 'changed' && <button className="mini" onClick={() => void onAssign(x.ids, { status: 'confirmed' })}>It’s right</button>}
      {x.kind === 'unassigned' && <select value="" onChange={(e) => e.target.value && void onAssign(x.ids, { jobId: e.target.value })}><option value="">Assign to…</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select>}
      {x.kind === 'gap' && (
        <span className="order-actions">
          <select value={fill.jobId} onChange={(e) => setFill({ ...fill, jobId: e.target.value })}>{jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}<option value={SHOP_JOB}>Shop and business</option></select>
          <select value={fill.phase} onChange={(e) => setFill({ ...fill, phase: e.target.value })}>{acts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
          <button className="mini" onClick={() => void saveEntry({ id: uid('time'), jobId: fill.jobId, phase: fill.phase, start: x.start, end: x.end, status: 'estimated', note: 'Filled in when checking the day' }, 'fit')}>Fill as estimated</button>
        </span>
      )}
      {x.kind === 'overlap' && x.ids.length === 2 && (
        <span className="order-actions">{x.ids.map((id) => { const e = shop.entries[id]; return e ? <button key={id} className="mini" onClick={() => void saveEntry(e, 'trim')}>Keep {activityLabel(String(e.phase))} {tod(e.start)}–{tod(e.end)}</button> : null; })}</span>
      )}
      {x.kind === 'forgotten' && <span className="order-actions"><input type="time" value={at} onChange={(e) => setAt(e.target.value)} /><button className="mini" onClick={() => { const d = new Date(x.start); const [h, m] = at.split(':').map(Number); d.setHours(h, m, 0, 0); if (d.getTime() < x.start) d.setDate(d.getDate() + 1); void stopTimer(Math.min(Date.now(), d.getTime())); }}>Clock out at that time</button></span>}
    </li>
  );
}
