// Cabinet Studio and the portal's Shop Clock. Once the clock has moved to the portal (one tap on the
// Job & clock tab), the portal is the one record of the timer and the owner's labor, shared with the
// shop kiosk and the iPhone: this mirrors it into the shop data the rest of the app reads (entries,
// the running timer, the CNC's runs), and sends every clock change to it. Before that move, the clock
// works as it always has, in the artifact's database; moving copies the entries over and leaves the
// originals where they were.
import { DEFAULT_ACTIVITIES, SHOP_JOB, type Activity } from '../../portal/src/clockCore';
import * as P from '../portal';
import { useShop, type Entry, type ShopJob } from './shop';
import type { MachineRun } from '../model/ownerTime';

export { SHOP_JOB };
export const portalClock = () => useShop.getState().clock.authority === 'portal';
const DAY = 864e5;

/** The activities: the portal's list once it's there, else the defaults. */
export const activitiesNow = (): Activity[] => useShop.getState().clock.state?.activities ?? DEFAULT_ACTIVITIES.filter((a) => !a.archived);
/** An activity's name, for an entry's id (the clock's earlier tasks keep theirs). */
export function activityLabel(id: string): string {
  const all = useShop.getState().clock.state?.activities ?? DEFAULT_ACTIVITIES;
  return all.find((a) => a.id === id)?.label ?? DEFAULT_ACTIVITIES.find((a) => a.id === id)?.label ?? id;
}

const set = (patch: Partial<ReturnType<typeof useShop.getState>['clock']>) => useShop.setState((s) => ({ clock: { ...s.clock, ...patch } }));
const fail = (e: unknown) => { set({ error: (e as Error).message }); throw e; };

/** The portal's state into the app: the timer (running), alerts, activities; entries when something changed. */
export function applyState(st: P.ClockState) {
  const prev = useShop.getState().clock.state;
  useShop.setState((s) => ({ timer: st.timer?.state === 'running' ? { jobId: st.timer.jobId, phase: st.timer.activity as Entry['phase'], start: st.timer.since } : null, clock: { ...s.clock, state: st, error: undefined, checkedAt: Date.now() } }));
  if (!prev || prev.rev !== st.rev) void refreshEntries(21);
}

/** Entries and the CNC's runs from `days` back (a full load: 400 days). */
export async function refreshEntries(days: number) {
  const from = Date.now() - days * DAY;
  const r = await P.clockEntries(from, Date.now() + 36e5).catch(() => null);
  if (!r) return;
  useShop.setState((s) => {
    const entries = Object.fromEntries(Object.entries(s.entries).filter(([, e]) => e.start < from));
    for (const e of r.entries) entries[e.id] = e as unknown as Entry;
    const runs = Object.fromEntries(Object.entries(s.runs).filter(([, x]) => x.start < from));
    for (const x of r.runs) runs[x.id] = x as unknown as MachineRun;
    return { entries, runs, clock: { ...s.clock, presence: r.presence } };
  });
}

let timerId = 0;
let jobsTimer = 0;
let lastJobs = '';
/** Use the portal's clock: load it, keep it current (every 20 seconds while this page is in view), send the jobs list. */
export async function startPortalClock() {
  if (timerId) return;
  set({ authority: 'portal' });
  try { applyState(await P.clockState()); await refreshEntries(400); }
  catch (e) { set({ error: `The portal’s clock didn’t answer: ${(e as Error).message}` }); }
  const poll = () => { if (document.visibilityState === 'visible') P.clockState().then(applyState, (e) => set({ error: (e as Error).message })); };
  timerId = window.setInterval(poll, 20e3);
  document.addEventListener('visibilitychange', poll);
  window.addEventListener('focus', poll);
  // The jobs list, whenever it changes (names and clients only: no prices)
  useShop.subscribe((s) => {
    const list = Object.values(s.jobs).map((j) => ({ id: j.id, name: j.name, ...(j.client ? { client: j.client } : {}), status: j.status === 'done' ? 'done' as const : 'active' as const }));
    const key = JSON.stringify(list);
    if (key === lastJobs) return;
    lastJobs = key;
    clearTimeout(jobsTimer);
    jobsTimer = window.setTimeout(() => void P.clockSyncJobs(list).catch(() => { lastJobs = ''; }), 1500);
  });
}

/** Is the portal's clock there (deployed, and the connector allows it)? */
export async function portalClockAvailable(): Promise<boolean> {
  try { const st = await P.clockState(); set({ available: true, state: useShop.getState().clock.state ?? st }); return true; }
  catch { set({ available: false }); return false; }
}

/* ---------- Changes ---------- */

export async function op(name: P.ClockOpName, a: { jobId?: string; activity?: string; at?: number } = {}) {
  try { const r = await P.clockOp(name, a); applyState(r.state); return r; } catch (e) { return fail(e); }
}
export async function saveEntryPortal(e: Entry, mode: 'refuse' | 'trim' | 'fit' = 'refuse') {
  try { await P.clockSaveEntry({ id: e.id, jobId: e.jobId, phase: e.phase, start: e.start, end: e.end, ...(e.note ? { note: e.note } : {}), ...(e.status ? { status: e.status } : {}) }, mode); await refreshEntries(Math.max(21, Math.ceil((Date.now() - e.start) / DAY) + 1)); }
  catch (er) { return fail(er); }
}
export async function deleteEntryPortal(id: string) {
  const e = useShop.getState().entries[id];
  try { await P.clockDeleteEntry(id); useShop.setState((s) => { const n = { ...s.entries }; delete n[id]; return { entries: n }; }); if (e) await refreshEntries(Math.ceil((Date.now() - e.start) / DAY) + 1); }
  catch (er) { return fail(er); }
}
export async function assignPortal(ids: string[], patch: { jobId?: string; activity?: string; status?: P.ClockEntry['status'] }) {
  try { const r = await P.clockAssign(ids, patch); await refreshEntries(45); return r; } catch (e) { return fail(e); }
}
export async function saveRunPortal(r: MachineRun) {
  try { await P.clockMachine('add', { start: r.start, end: r.end, attended: r.attended, jobId: r.jobId }); await refreshEntries(Math.ceil((Date.now() - r.start) / DAY) + 1); } catch (e) { return fail(e); }
}
export async function deleteRunPortal(id: string) {
  try { await P.clockMachine('delete', { id }); useShop.setState((s) => { const n = { ...s.runs }; delete n[id]; return { runs: n }; }); } catch (e) { return fail(e); }
}

/* ---------- Moving the clock to the portal ---------- */

/**
 * Copy the clock to the portal and use it from now on: the jobs, every entry and CNC run (by id, as
 * they are), and a running timer (from when it started). The entries stay in the artifact's database
 * too, untouched. Safe to run again: anything already copied is left as it is.
 */
export async function moveClockToPortal(onStep: (t: string) => void = () => {}): Promise<{ entries: number; runs: number }> {
  const s = useShop.getState();
  const jobs = Object.values(s.jobs) as ShopJob[];
  onStep('Sending the jobs…');
  await P.clockSyncJobs(jobs.map((j) => ({ id: j.id, name: j.name, ...(j.client ? { client: j.client } : {}), status: j.status === 'done' ? 'done' : 'active' })));
  const entries = Object.values(s.entries);
  const runs = Object.values(s.runs);
  const chunks = Math.max(1, Math.ceil(entries.length / 300));
  for (let i = 0; i < chunks; i++) {
    onStep(`Copying entries ${Math.min((i + 1) * 300, entries.length)} of ${entries.length}…`);
    await P.clockImport(entries.slice(i * 300, (i + 1) * 300), i === 0 ? runs : []);
  }
  if (s.timer) { onStep('Carrying over the running timer…'); await P.clockOp('start', { jobId: s.timer.jobId, activity: s.timer.phase, at: s.timer.start, opId: `cs-move-${s.timer.start}` }).catch(() => undefined); }
  return { entries: entries.length, runs: runs.length };
}

/**
 * After copying: every entry here, checked against the portal's copy (id, project, activity, start,
 * end, note). Run before switching over, so nothing is relied on until it matches.
 */
export async function verifyMove(local: Entry[]): Promise<{ checked: number; matched: number; missing: string[]; differ: string[] }> {
  if (!local.length) return { checked: 0, matched: 0, missing: [], differ: [] };
  const from = Math.min(...local.map((e) => e.start)) - DAY, to = Math.max(...local.map((e) => e.end)) + DAY;
  const r = await P.clockEntries(from, to);
  const there = new Map(r.entries.map((e) => [e.id, e]));
  const missing: string[] = [], differ: string[] = [];
  for (const e of local) {
    const p = there.get(e.id);
    if (!p) { missing.push(e.id); continue; }
    if (p.jobId !== e.jobId || String(p.phase) !== String(e.phase) || p.start !== e.start || p.end !== e.end || (p.note ?? '') !== (e.note ?? '')) differ.push(e.id);
  }
  return { checked: local.length, matched: local.length - missing.length - differ.length, missing, differ };
}
