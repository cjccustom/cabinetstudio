import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { releaseOf } from '../model/release';
import {
  PHASES, deleteEntry, deleteTodo, dismissError, exportCsv, exportShopBackup, readBackup, restorePlan, restoreShopBackup, hours, jobHours, newTodo, saveEntry, saveJob, saveTodo, setRate, startShop, startTimer, stopTimer, useShop,
  type Entry, type ShopJob,
} from '../shop/shop';
import { jobNumbers, starterTodos } from '../shop/fromDesign';
import { uid } from '../model/defaults';
import { Field, Section } from './fields';
import { FileButton } from './FileButton';
import { ShopPlanning } from './Planning';
import { jobKeyOf } from '../model/procurement';
import { askConfirm } from './Confirm';
import { SHOP_JOB, activitiesNow, activityLabel, moveClockToPortal, op as clockOp, portalClockAvailable, applyState, verifyMove } from '../shop/clockSync';
import { clockDevices, clockMachine, clockSettings, clockState } from '../portal';
import { setClockAuthority, downloadText, shopBackup, timeLogCsv } from '../shop/shop';

const clockStateNow = () => clockState().then(applyState, () => undefined);

const money = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(Math.round(v)).toLocaleString('en-US')}`;
const hrs = (h: number) => `${h.toFixed(1)} hr`;
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const tod = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const hhmm = (t: number) => new Date(t).toTimeString().slice(0, 5);
const dur = (ms: number) => { const m = Math.round(ms / 6e4); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };

/** Re-render every second while the clock runs. */
function useTick(on: boolean) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setN((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}

function useShopStart() {
  useEffect(() => { void startShop(); }, []);
  return useShop();
}

const activeJobs = (jobs: Record<string, ShopJob>) => Object.values(jobs).filter((j) => j.status !== 'done').sort((a, b) => b.createdAt - a.createdAt);

/* ---------- Left: the clock ---------- */

export function JobClock() {
  const shop = useShopStart();
  const linked = useStore((s) => s.project.shopJobId);
  const [pickJob, setPickJob] = useState<string | null>(null);
  const [phase, setPhase] = useState<string>('Casework');
  const [adding, setAdding] = useState(false);
  const [allActs, setAllActs] = useState(false);
  const [busy, setBusy] = useState('');
  const portal = shop.clock.authority === 'portal';
  const cs = shop.clock.state;
  const pt = portal ? cs?.timer ?? null : null;
  const t = shop.timer && (shop.jobs[shop.timer.jobId] || shop.timer.jobId === SHOP_JOB) ? shop.timer : null;
  useTick(!!t || pt?.state === 'paused');
  useEffect(() => { if (!portal && shop.mode !== 'loading' && shop.clock.available == null) void portalClockAvailable(); }, [portal, shop.mode, shop.clock.available]);
  const active = activeJobs(shop.jobs);
  const job = pickJob && (shop.jobs[pickJob] || pickJob === SHOP_JOB) ? pickJob : linked && shop.jobs[linked]?.status === 'active' ? linked : active[0]?.id;
  const today = dayKey(Date.now());
  const todays = Object.values(shop.entries).filter((e) => dayKey(e.start) === today).sort((a, b) => b.start - a.start);
  const total = todays.reduce((a, e) => a + e.end - e.start, 0) + (t ? Date.now() - t.start : 0);
  const acts = activitiesNow().filter((a) => a.kind !== 'machine' && a.kind !== 'break');
  const favs = (cs?.favorites ?? ['Casework', 'Face frames', 'Finishing', 'Install', 'CNC setup', 'Admin']).map((id) => acts.find((a) => a.id === id)).filter(Boolean) as typeof acts;
  const shown = allActs ? acts : favs;
  const jobName = (id: string) => (id === SHOP_JOB ? 'Shop and business' : shop.jobs[id]?.name ?? 'Project');
  const run = async (label: string, f: () => Promise<unknown>) => { setBusy(label); try { await f(); } catch (e) { useShop.setState({ error: (e as Error).message }); } finally { setBusy(''); } };
  const switchTo = (id: string) => {
    const a = acts.find((x) => x.id === id);
    if (!t) return setPhase(id);
    if (portal) void run('Switching…', () => clockOp('switchActivity', { activity: id, ...(a?.project && t.jobId === SHOP_JOB ? { jobId: job && job !== SHOP_JOB ? job : undefined } : {}) }));
    else void startTimer(t.jobId, id);
  };
  const alert = portal ? cs?.alerts?.[0] : undefined;
  return (
    <aside className="sidebar shop-clock">
      <div className="clock-top">
        <div>
          <div className="eyebrow">{new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h3>Shop clock</h3>
        </div>
        <div className="today"><div className="eyebrow">Today</div><b>{hrs(hours(total))}</b></div>
      </div>
      {shop.error && <p className="warn">{shop.error} <button className="mini" onClick={dismissError}>Dismiss</button></p>}
      {shop.clock.error && <p className="warn">{shop.clock.error}</p>}
      {shop.clock.notice && <p className="hint">{shop.clock.notice} <button className="mini" onClick={() => useShop.setState((s) => ({ clock: { ...s.clock, notice: undefined } }))}>OK</button></p>}
      {shop.mode === 'local' && !portal && <p className="hint">Saving the clock in this browser only. Open Cabinet Studio from claude.ai to share it with your phone.</p>}
      {shop.mode === 'loading' && <p className="hint">Loading the clock…</p>}
      {!portal && shop.clock.available && <MoveClock />}
      {alert && <ForgottenTimer text={alert.text} since={pt?.since ?? alert.since} />}
      {t ? (
        <div className="clock-card running">
          <div className="row-between"><span className="pill live">On the clock</span><span className="muted">since {tod(t.start)}</span></div>
          <div className="elapsed">{clock(Date.now() - t.start)}</div>
          <div><strong>{jobName(t.jobId)}</strong><div className="muted">{activityLabel(t.phase)}</div></div>
          <div className="order-actions">
            {portal && <><button className="mini" disabled={!!busy} onClick={() => void run('…', () => clockOp('break'))}>Break</button><button className="mini" disabled={!!busy} onClick={() => void run('…', () => clockOp('pause'))}>Pause</button></>}
            <button className="big stop" disabled={!!busy} onClick={() => void stopTimer()}>Clock out</button>
          </div>
          <div className="row-between"><div className="eyebrow">Switch activity (the project carries on)</div><button className="mini" onClick={() => setAllActs(!allActs)}>{allActs ? 'Favorites' : 'All'}</button></div>
          <div className="chips">{shown.filter((a) => a.id !== t.phase).map((a) => <button key={a.id} className="chip" onClick={() => switchTo(a.id)}>{a.label}</button>)}</div>
          {portal && <label className="eyebrow">Switch project <select value={t.jobId} onChange={(e) => void run('…', () => clockOp('switchJob', { jobId: e.target.value }))}>{[...active.map((j) => <option key={j.id} value={j.id}>{j.name}</option>), <option key={SHOP_JOB} value={SHOP_JOB}>Shop and business</option>]}</select></label>}
        </div>
      ) : pt?.state === 'paused' ? (
        <div className="clock-card">
          <div className="row-between"><span className="pill">{pt.paused === 'break' ? 'On a break' : 'Paused'}</span><span className="muted">since {tod(pt.since)}</span></div>
          <div className="elapsed">{clock(Date.now() - pt.since)}</div>
          <div><strong>{jobName(pt.jobId)}</strong><div className="muted">{activityLabel(pt.activity)}</div></div>
          <div className="order-actions"><button className="big primary" onClick={() => void run('…', () => clockOp('resume'))}>Resume</button><button className="big stop" onClick={() => void stopTimer()}>Clock out</button></div>
        </div>
      ) : active.length || portal ? (
        <div className="clock-card">
          {portal && cs?.last && <button className="big primary" onClick={() => void run('…', () => clockOp('resumeLast'))}>Start: {activityLabel(cs.last.activity)} · {jobName(cs.last.jobId)}</button>}
          <div className="eyebrow">Job</div>
          <div className="joblist">
            {active.map((j) => (
              <button key={j.id} className="jobpick" aria-pressed={job === j.id} onClick={() => setPickJob(j.id)}>
                <span><b>{j.name}</b>{j.client && <small className="muted"> · {j.client}</small>}</span>
                <span className="muted">{hrs(jobHours(j.id, shop).total)}</span>
              </button>
            ))}
            {portal && <button className="jobpick" aria-pressed={job === SHOP_JOB} onClick={() => setPickJob(SHOP_JOB)}><span><b>Shop and business</b><small className="muted"> · marketing, the books, maintenance</small></span></button>}
          </div>
          <div className="row-between"><div className="eyebrow">Activity</div><button className="mini" onClick={() => setAllActs(!allActs)}>{allActs ? 'Favorites' : 'All'}</button></div>
          <div className="chips">{shown.map((a) => <button key={a.id} className="chip" aria-pressed={phase === a.id} onClick={() => setPhase(a.id)}>{a.label}</button>)}</div>
          <button className="big primary" disabled={!job || !!busy} onClick={() => { const a = acts.find((x) => x.id === phase); if (job) void startTimer(a && !a.project ? SHOP_JOB : job, phase); }}>Clock in</button>
        </div>
      ) : (
        <p className="hint">No open jobs on the clock yet. Add this design’s job from the middle of this page once it’s sold.</p>
      )}
      {portal && <MachineCard />}
      <div className="row-between" style={{ marginTop: 14 }}>
        <h4 className="sub" style={{ margin: 0 }}>Today</h4>
        <span>
          <button className="mini" onClick={() => { try { localStorage.setItem('cabinet-studio.biz.part.v1', 'time'); } catch { /* fine */ } useStore.getState().setMode('biz'); }}>Check the day</button>
          {active.length > 0 && <button className="mini" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add time by hand'}</button>}
        </span>
      </div>
      {adding && <EntryForm jobId={job} onDone={() => setAdding(false)} />}
      {todays.length ? <div className="entries">{todays.map((e) => <EntryRow key={e.id} e={e} />)}</div> : <p className="hint">Nothing logged yet today.</p>}
      {portal && <ClockSetup />}
    </aside>
  );
}

/** One tap: the clock moves to the portal, shared with the shop tablet and the iPhone. */
function MoveClock() {
  const shop = useShop();
  const [step, setStep] = useState('');
  const [done, setDone] = useState('');
  const n = Object.keys(shop.entries).length;
  const [saved, setSaved] = useState(n === 0);
  const backup = async () => {
    const day = new Date().toISOString().slice(0, 10);
    const a = await downloadText(`Shop clock before the move ${day}.json`, JSON.stringify(shopBackup(), null, 1));
    const b = await downloadText(`Shop clock before the move ${day}.csv`, timeLogCsv(useShop.getState(), activityLabel), 'text/csv');
    setSaved(a && b);
    if (!a || !b) setDone('The backup wasn’t saved. Try again; the move waits for it.');
  };
  const go = async () => {
    try {
      const local = Object.values(useShop.getState().entries);
      const r = await moveClockToPortal(setStep);
      setStep('Checking every entry on the portal…');
      const v = await verifyMove(local);
      if (v.matched !== v.checked) { setDone(`Copied, but ${v.missing.length} entries are missing and ${v.differ.length} differ on the portal, so the clock stays here. Nothing was lost; try again.`); return; }
      await setClockAuthority('portal');
      useShop.setState((s) => ({ clock: { ...s.clock, notice: `Moved and checked: all ${v.checked} entries are on the portal with the same project, activity, start, end and note, and ${r.runs} CNC runs. They’re still kept here too.` } }));
    }
    catch (e) { setDone(`It didn’t finish: ${(e as Error).message}. Nothing was lost; try again (anything already copied isn’t copied twice).`); }
    finally { setStep(''); }
  };
  return (
    <div className="clock-card">
      <b>Share the clock with the shop tablet and your iPhone</b>
      <p className="hint">The clock moves to the portal so every device runs the same timer. Your {n} entries on this device are copied there, checked one by one, and stay here as well. If you’ve used the clock on more than one browser, do this on each: entries already copied aren’t copied again.</p>
      <ol className="hint">
        <li><button className="mini" onClick={() => void backup()}>{saved && n ? 'Backup saved ✓ (save again)' : 'Save a backup first'}</button> (a full backup file, and the time log as a spreadsheet)</li>
        <li>{done ? done : <button className="primary" disabled={!!step || !saved} onClick={() => void go()}>{step || 'Move the clock to the portal'}</button>}</li>
      </ol>
    </div>
  );
}

/** A timer left running: when did work stop? */
function ForgottenTimer({ text, since }: { text: string; since: number }) {
  const [at, setAt] = useState(() => hhmm(Math.min(Date.now(), since + 8 * 36e5)));
  const [day, setDay] = useState(() => dayKey(since));
  return (
    <div className="clock-card warn-card">
      <b>{text}</b>
      <div className="grid2"><input type="date" value={day} onChange={(e) => setDay(e.target.value)} /><input type="time" value={at} onChange={(e) => setAt(e.target.value)} /></div>
      <div className="order-actions"><button className="stop" onClick={() => void stopTimer(Math.min(Date.now(), new Date(`${day}T${at}`).getTime()))}>Clock out at that time</button></div>
    </div>
  );
}

/** The CNC's own run time, apart from the owner's. */
function MachineCard() {
  const m = useShop((s) => s.clock.state?.machine);
  const t = useShop((s) => s.timer);
  const [att, setAtt] = useState(false);
  useTick(!!m);
  return (
    <div className="row-between machine-row">
      <span>CNC {m ? <b>running {clock(Date.now() - m.since)}</b> : 'idle'}</span>
      {m ? <button className="mini" onClick={() => void clockMachine('stop').then(() => clockStateNow())}>CNC stop</button>
        : <span><label className="mini-check"><input type="checkbox" checked={att} onChange={(e) => setAtt(e.target.checked)} /> attended</label> <button className="mini" onClick={() => void clockMachine('start', { jobId: t?.jobId, attended: att }).then(() => clockStateNow())}>CNC start</button></span>}
    </div>
  );
}

/** Devices (pair the kiosk and the iPhone, remove them) and Cabinet Studio's activity detection. */
function ClockSetup() {
  const cs = useShop((s) => s.clock.state);
  const [devs, setDevs] = useState<Awaited<ReturnType<typeof clockDevices>> | null>(null);
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const [label, setLabel] = useState('Shop tablet');
  const load = () => clockDevices().then(setDevs, () => setDevs(null));
  const auto = cs?.settings.auto;
  const putAuto = (patch: Partial<NonNullable<typeof auto>>) => void clockSettings({ auto: { ...auto!, ...patch } }).then(() => clockStateNow());
  return (
    <details className="clock-setup" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !devs) void load(); }}>
      <summary className="eyebrow">Devices and detection</summary>
      <h4 className="sub">Devices</h4>
      {devs ? <ul className="dash-list">{devs.devices.map((d) => <li key={d.id}>{d.label} <span className="muted">({d.kind}{d.lastSeen ? `, seen ${new Date(d.lastSeen).toLocaleDateString()}` : ''})</span> <button className="mini" onClick={() => { if (confirm(`Remove ${d.label}? It stops working at once.`)) void clockDevices({ revoke: d.id }).then(load); }}>Remove</button></li>)}{!devs.devices.length && <li className="muted">None yet.</li>}</ul> : <p className="hint">Loading…</p>}
      <div className="grid2"><input value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Device name" /><button className="mini" onClick={() => void clockDevices({ pair: true, label }).then((r) => { setCode(r.pairing ?? null); setDevs(r); })}>Pair a device</button></div>
      {code && <p className="pair-code">Code <b>{code.code}</b> <span className="muted">(15 minutes, once)</span><br /><span className="hint">On the tablet or iPad open <b>{devs?.kiosk}</b> and type it; in the iPhone app, Pair. Add the kiosk to the Home Screen from the Share menu.</span></p>}
      {devs && <p className="hint">Live Activity pushes to the iPhone: {devs.live_activity_push ? 'on' : 'not set up (the Apple key isn’t on the portal yet)'}.</p>}
      <h4 className="sub">Detecting work in Cabinet Studio</h4>
      {auto && <>
        <label className="mini-check"><input type="checkbox" checked={auto.enabled} onChange={(e) => putAuto({ enabled: e.target.checked })} /> Note time spent working in Cabinet Studio (as provisional entries to confirm)</label>
        <div className="grid2">
          <label>Idle after, minutes <input type="number" min={1} max={60} defaultValue={auto.idleMinutes} onBlur={(e) => putAuto({ idleMinutes: Math.max(1, +e.target.value || 5) })} /></label>
          <label>Shortest kept, minutes <input type="number" min={1} max={60} defaultValue={auto.minMinutes} onBlur={(e) => putAuto({ minMinutes: Math.max(1, +e.target.value || 3) })} /></label>
        </div>
        <p className="hint">Only that you were active, on which tab and design: never what you type. Nothing is noted while the timer runs, while the page is in the background, or after the idle time. Each tab counts as: {Object.entries(auto.map).map(([k, v]) => `${k} → ${activityLabel(v)}`).join(', ')}.</p>
      </>}
    </details>
  );
}

function EntryRow({ e, showJob = true }: { e: Entry; showJob?: boolean }) {
  const jobs = useShop((s) => s.jobs);
  const [edit, setEdit] = useState(false);
  if (edit) return <EntryForm entry={e} onDone={() => setEdit(false)} />;
  return (
    <button className="entry" onClick={() => setEdit(true)} title="Edit">
      <span>{showJob && <b>{e.jobId === SHOP_JOB ? 'Shop and business' : jobs[e.jobId]?.name ?? 'Deleted job'}</b>}<small>{activityLabel(e.phase)} · {tod(e.start)}–{tod(e.end)}{e.note ? ` · ${e.note}` : ''}{e.status === 'provisional' ? ' · detected' : e.status === 'estimated' ? ' · estimated' : ''}{e.review ? ' · check' : ''}</small></span>
      <span className="num">{dur(e.end - e.start)}</span>
    </button>
  );
}

function EntryForm({ entry, jobId, onDone }: { entry?: Entry; jobId?: string; onDone: () => void }) {
  const jobs = useShop((s) => s.jobs);
  const now = Date.now();
  const e: Entry = entry ?? { id: '', jobId: jobId ?? activeJobs(jobs)[0]?.id ?? '', phase: 'Casework', start: now - 36e5, end: now };
  const [overlap, setOverlap] = useState(false);
  const [f, setF] = useState({ jobId: e.jobId, phase: e.phase, date: dayKey(e.start), start: hhmm(e.start), end: hhmm(e.end), note: e.note ?? '' });
  const [err, setErr] = useState('');
  const save = () => {
    const s = new Date(`${f.date}T${f.start}`).getTime(), en = new Date(`${f.date}T${f.end}`).getTime();
    if (!f.jobId || isNaN(s) || isNaN(en)) return setErr('Fill in the job, date, start and end.');
    if (en <= s) return setErr('End has to be after start.');
    const next: Entry = { ...(entry ?? {}), id: entry?.id || uid('time'), jobId: f.jobId, phase: f.phase, start: s, end: en, ...(f.note ? { note: f.note } : {}), ...(entry?.status === 'provisional' ? { status: 'confirmed' as const } : {}) };
    if (!entry?.note && !f.note) delete next.note;
    saveEntry(next, mode).then(onDone, (x: Error) => { if (/overlaps other time/.test(x.message)) { setOverlap(true); setErr('That overlaps other time on the clock.'); } else setErr(x.message); });
  };
  let mode: 'refuse' | 'trim' | 'fit' = 'refuse';
  return (
    <div className="entry-form">
      <select aria-label="Job" value={f.jobId} onChange={(x) => setF({ ...f, jobId: x.target.value })}>
        {Object.values(jobs).map((j) => <option key={j.id} value={j.id}>{j.name}{j.status === 'done' ? ' (finished)' : ''}</option>)}
        <option value={SHOP_JOB}>Shop and business</option>
      </select>
      <select aria-label="Activity" value={f.phase} onChange={(x) => setF({ ...f, phase: x.target.value })}>{[...activitiesNow().filter((a) => a.kind !== 'machine' && a.kind !== 'break').map((a) => <option key={a.id} value={a.id}>{a.label}</option>), ...(activitiesNow().some((a) => a.id === f.phase) ? [] : [<option key={f.phase} value={f.phase}>{activityLabel(f.phase)}</option>])]}</select>
      <div className="grid3">
        <input aria-label="Date" type="date" value={f.date} onChange={(x) => setF({ ...f, date: x.target.value })} />
        <input aria-label="Start" type="time" value={f.start} onChange={(x) => setF({ ...f, start: x.target.value })} />
        <input aria-label="End" type="time" value={f.end} onChange={(x) => setF({ ...f, end: x.target.value })} />
      </div>
      <input aria-label="Note" placeholder="Note (optional)" value={f.note} onChange={(x) => setF({ ...f, note: x.target.value })} />
      {err && <p className="warn">{err}</p>}
      {overlap && <div className="order-actions"><button className="mini" onClick={() => { mode = 'trim'; save(); }}>Make room (shorten the others)</button><button className="mini" onClick={() => { mode = 'fit'; save(); }}>Only the free time</button></div>}
      <div className="order-actions">
        <button className="primary" onClick={save}>{entry ? 'Save' : 'Add time'}</button>
        <button className="mini" onClick={onDone}>Cancel</button>
        {entry && <button className="mini danger" onClick={() => { void deleteEntry(entry.id); onDone(); }}>Delete</button>}
      </div>
    </div>
  );
}

/* ---------- Middle: this job ---------- */

export function JobMain() {
  const shop = useShopStart();
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const nums = useMemo(() => jobNumbers(project), [project]);
  const job = project.shopJobId ? shop.jobs[project.shopJobId] : undefined;
  useTick(!!shop.timer && shop.timer.jobId === job?.id);
  const deposit = releaseOf(project).depositDate;
  const link = (id: string | undefined) => commit((p) => ({ ...p, shopJobId: id }));

  if (!job) {
    const unlinked = activeJobs(shop.jobs);
    return (
      <main className="stage job-stage">
        <div className="job-start">
          <h2>{project.name}</h2>
          {project.shopJobId && shop.mode !== 'loading' && <p className="warn">This design’s clock job was deleted.</p>}
          <p>{deposit ? `Deposit received ${new Date(deposit + 'T12:00').toLocaleDateString()}.` : 'No deposit recorded yet (Shop › Orders). Usually you’d start the job once it’s sold.'}</p>
          <div className="stats">
            <Stat label="Quote" value={money(nums.quote)} />
            <Stat label="Materials" value={money(nums.materials)} />
            <Stat label="Estimated hours" value={nums.estHours.toFixed(1)} />
          </div>
          <div className="order-actions">
            <button className="primary" disabled={shop.mode === 'loading'} onClick={() => {
              const id = uid('job');
              void saveJob({ id, name: project.name, client: '', ...nums, status: 'active', createdAt: Date.now(), jobKey: jobKeyOf(project) });
              for (const [i, text] of starterTodos(project).entries()) void saveTodo(newTodo(id, text, i));
              link(id);
            }}>Start this job on the shop clock</button>
            {unlinked.length > 0 && (
              <select aria-label="Link to a job already on the clock" value="" onChange={(e) => e.target.value && link(e.target.value)}>
                <option value="">…or link to a job already on the clock</option>
                {unlinked.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
              </select>
            )}
          </div>
          <p className="hint">Starting the job puts it on the clock with the quote, materials and the labor estimate split by task, and gives it a to-do list for ordering and install.</p>
        </div>
      <ShopPlanning />
      </main>
    );
  }

  const h = jobHours(job.id, shop);
  const net = job.quote - job.materials;
  const breakEven = shop.rate ? net / shop.rate : 0;
  // Earning per hour means nothing until there's real time on the job
  const earning = h.total >= 0.25 ? net / h.total : 0;
  const profit = net - h.total * shop.rate;
  const stale = nums.quote !== job.quote || nums.materials !== job.materials || nums.estHours !== job.estHours;
  const entries = Object.values(shop.entries).filter((e) => e.jobId === job.id).sort((a, b) => b.start - a.start);
  const days = new Map<string, Entry[]>();
  for (const e of entries) days.set(dayKey(e.start), [...(days.get(dayKey(e.start)) ?? []), e]);
  const scale = Math.max(h.total, breakEven, job.estHours, 1) * 1.1;
  return (
    <main className="stage job-stage">
      <div className="job-head">
        <div>
          <div className="eyebrow">{job.status === 'done' ? 'Finished job' : 'Open job'}</div>
          <BlurInput className="name-input" label="Job name" value={job.name} onSave={(v) => void saveJob({ ...job, name: v || job.name })} />
          <BlurInput className="client-input" label="Client" placeholder="Client" value={job.client} onSave={(v) => void saveJob({ ...job, client: v })} />
        </div>
        <div className="order-actions">
          {job.status === 'done'
            ? <button onClick={() => void saveJob({ ...job, status: 'active' })}>Reopen</button>
            : <button onClick={() => { if (shop.timer?.jobId === job.id) void stopTimer(); void saveJob({ ...job, status: 'done' }); }}>Mark finished</button>}
          <button className="mini" onClick={() => link(undefined)} title="This design stops pointing at the clock job; the job and its hours stay on the clock">Unlink</button>
        </div>
      </div>
      <div className="tape" role="img" aria-label={`${hrs(h.total)} logged, estimate ${hrs(job.estHours)}, break-even ${hrs(breakEven)}`}>
        <div className="used" style={{ width: `${Math.min(100, (h.total / scale) * 100)}%` }} />
        {job.estHours > 0 && <div className="mark est" style={{ left: `${(job.estHours / scale) * 100}%` }} />}
        {breakEven > 0 && <div className="mark be" style={{ left: `${(breakEven / scale) * 100}%` }} />}
      </div>
      <div className="tape-legend"><span><i className="k used" />{hrs(h.total)} logged</span><span><i className="k est" />{hrs(job.estHours)} estimated</span><span><i className="k be" />{hrs(breakEven)} break-even</span></div>
      <div className="stats">
        <Stat label="Hours logged" value={h.total.toFixed(1)} sub={job.estHours ? `${Math.round((h.total / job.estHours) * 100)}% of estimate` : undefined} />
        <Stat label="Earning per hour" value={earning ? money(earning) : '—'} good={earning ? earning >= shop.rate : undefined} />
        <Stat label="Quote − materials" value={money(net)} />
        <Stat label="Profit over shop rate" value={money(profit)} good={profit >= 0} />
      </div>
      {stale && (
        <p className="hint">
          The design has changed since this job went on the clock (quote {money(nums.quote)}, materials {money(nums.materials)}, {nums.estHours.toFixed(1)} hr).{' '}
          <button className="mini" onClick={() => void saveJob({ ...job, ...nums })}>Update the job</button>
        </p>
      )}

      <h3>Estimate vs. actual</h3>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Task</th><th className="num">Estimated</th><th className="num">Actual</th><th className="num">Difference</th></tr></thead>
          <tbody>
            {PHASES.filter((p) => job.estByPhase?.[p] || h.byPhase[p]).map((p) => {
              const est = job.estByPhase?.[p] ?? 0, act = h.byPhase[p] ?? 0;
              return (
                <tr key={p}>
                  <td>{p}</td>
                  <td className="num">{est ? est.toFixed(1) : '—'}</td>
                  <td className="num">{act ? act.toFixed(1) : '—'}</td>
                  <td className={`num ${est && act > est ? 'bad' : ''}`}>{est && act ? `${act > est ? '+' : '−'}${Math.abs(act - est).toFixed(1)}` : ''}</td>
                </tr>
              );
            })}
            <tr className="total"><td>Total</td><td className="num">{job.estHours.toFixed(1)}</td><td className="num">{h.total.toFixed(1)}</td><td className={`num ${h.total > job.estHours ? 'bad' : ''}`}>{h.total ? `${h.total > job.estHours ? '+' : '−'}${Math.abs(h.total - job.estHours).toFixed(1)}` : ''}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="hint">The estimate uses Estimate’s labor standards. Material runs, milling and finishing are counted inside casework there; once a few jobs are logged here, the standards can be set from your real hours.</p>

      <h3>Time log</h3>
      {[...days].map(([k, es]) => (
        <div key={k}>
          <div className="eyebrow">{new Date(k + 'T12:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · {hrs(es.reduce((t, e) => t + hours(e.end - e.start), 0))}</div>
          <div className="entries">{es.map((e) => <EntryRow key={e.id} e={e} showJob={false} />)}</div>
        </div>
      ))}
      {!entries.length && <p className="hint">Entries show up here as you clock in and out.</p>}
      <ShopPlanning />
    </main>
  );
}

/** A text box that saves when you leave it, so typing doesn't write on every key. */
function BlurInput({ value, onSave, label, className, placeholder }: { value: string; onSave: (v: string) => void; label: string; className?: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input className={className} aria-label={label} placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)}
    onBlur={() => v.trim() !== value && onSave(v.trim())} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

function Stat({ label, value, sub, good }: { label: string; value: string; sub?: string; good?: boolean }) {
  return (
    <div className="stat">
      <span className="eyebrow">{label}</span>
      <b className={good === undefined ? '' : good ? 'good' : 'bad'}>{value}</b>
      {sub && <span className="muted">{sub}</span>}
    </div>
  );
}

/* ---------- Right: to-dos, notes, shop report ---------- */

export function JobSide() {
  const shop = useShopStart();
  const project = useStore((s) => s.project);
  const job = project.shopJobId ? shop.jobs[project.shopJobId] : undefined;
  const [text, setText] = useState('');
  const [notes, setNotes] = useState(job?.notes ?? '');
  useEffect(() => { setNotes(job?.notes ?? ''); }, [job?.id, job?.notes]);
  const todos = job ? Object.values(shop.todos).filter((t) => t.jobId === job.id).sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt) : [];
  const open = todos.filter((t) => !t.done).length;
  const add = () => { if (job && text.trim()) { void saveTodo(newTodo(job.id, text.trim())); setText(''); } };
  return (
    <aside className="panel">
      <div className="panel-body">
        {job ? (
          <>
            <Section title="To do" aside={<span className="muted">{open} open</span>}>
              <ul className="todos">
                {todos.map((t) => (
                  <li key={t.id} className={t.done ? 'done' : ''}>
                    <label><input type="checkbox" checked={t.done} onChange={(e) => void saveTodo({ ...t, done: e.target.checked })} /> <span>{t.text}</span></label>
                    <button className="mini" aria-label="Delete" onClick={() => void deleteTodo(t.id)}>×</button>
                  </li>
                ))}
              </ul>
              <div className="todo-add">
                <input aria-label="New to-do" placeholder="Add a to-do" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
                <button onClick={add}>Add</button>
              </div>
              {!todos.length && <button className="mini" onClick={() => starterTodos(project).forEach((x, i) => void saveTodo(newTodo(job.id, x, i)))}>Add the ordering & install checklist</button>}
            </Section>
            <Section title="Notes">
              <textarea className="job-notes" aria-label="Job notes" rows={8} value={notes} placeholder="Site details, customer decisions, anything to remember on this job"
                onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (job.notes ?? '') && void saveJob({ ...job, notes })} />
            </Section>
          </>
        ) : (
          <p className="hint">Start the job on the shop clock to get its to-do list and notes.</p>
        )}
        <ShopReport />
      </div>
    </aside>
  );
}

function ShopReport() {
  const shop = useShop();
  const [rate, setR] = useState(String(shop.rate));
  useEffect(() => setR(String(shop.rate)), [shop.rate]);
  const rows = Object.values(shop.jobs).map((j) => {
    const h = jobHours(j.id, shop).total;
    return { j, h, eff: h ? (j.quote - j.materials) / h : 0 };
  }).filter((r) => r.h >= 0.25).sort((a, b) => a.eff - b.eff);
  // Only finished jobs say anything about how estimates hold up
  const withEst = rows.filter((r) => r.j.estHours && r.j.status === 'done');
  const avg = withEst.length ? withEst.reduce((t, r) => t + r.h / r.j.estHours, 0) / withEst.length : 0;
  return (
    <Section title="All jobs">
      <Field label="Shop rate ($ per hour)" htmlFor="shop-rate" hint="What each shop hour has to bring in. Break-even and profit are figured against it.">
        <input id="shop-rate" inputMode="decimal" value={rate} onChange={(e) => setR(e.target.value)} onBlur={() => { const v = parseFloat(rate); if (v >= 0 && v !== shop.rate) void setRate(v); }} />
      </Field>
      {rows.length ? (
        <>
          {avg > 0 && <p className="hint">Across finished jobs, actual time runs {Math.round(avg * 100)}% of estimate{avg > 1.05 ? ': the labor standards are low' : avg < 0.95 ? ': the labor standards are generous' : ''}.</p>}
          <div className="table-wrap">
            <table>
              <thead><tr><th>Job</th><th className="num">Hours</th><th className="num">Est.</th><th className="num">$/hr</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.j.id}><td>{r.j.name}{r.j.status === 'done' ? '' : ' •'}</td><td className="num">{r.h.toFixed(1)}</td><td className="num">{r.j.estHours ? r.j.estHours.toFixed(0) : '—'}</td><td className={`num ${r.eff >= shop.rate ? 'good' : 'bad'}`}>{money(r.eff)}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="hint">Lowest earning rate first. • = still open.</p>
        </>
      ) : <p className="hint">No time logged yet.</p>}
      {shop.canExport && <button className="mini" onClick={() => void exportCsv()}>Export time log (CSV)</button>}
      <ShopBackupButtons />
    </Section>
  );
}

/** The whole shop's shared data (jobs, time, to-dos, prices, parts, furniture, saved cabinets, offcuts, machine) to a file, and back. */
function ShopBackupButtons() {
  const shop = useShop();
  const [msg, setMsg] = useState('');
  const restore = async (file: File) => {
    try {
      const b = readBackup(await file.text());
      const plan = restorePlan(b);
      if (!plan.length) { setMsg('Everything in that backup is already here.'); return; }
      const words = plan.map((x) => `${x.kind}: ${x.add} to add, ${x.replace} to replace`).join('; ');
      if (!(await askConfirm(`Restore the shop backup from ${new Date(b.at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}? ${words}. Nothing added since is deleted.`, 'Restore'))) return;
      setMsg(`Restored ${await restoreShopBackup(b)} entries.`);
    } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div className="order-actions">
      {shop.canExport && <button className="mini" onClick={async () => setMsg((await exportShopBackup()) ? 'Backup saved.' : '')}>Back up shop data</button>}
      <FileButton onFiles={(f) => { const file = f?.[0]; if (file) void restore(file); }}>Restore a backup…</FileButton>
      {msg && <span className="hint">{msg}</span>}
    </div>
  );
}
