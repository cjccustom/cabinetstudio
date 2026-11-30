// The Shop Clock's one authoritative record: the owner's timer, labor entries, the CNC's run time,
// arrival and departure events, the activity list and settings. Every interface (Cabinet Studio, the
// shop kiosk, the iPhone app, its widgets, Live Activity and Shortcuts) changes the clock through
// these operations, one at a time (the Durable Object in clockDO.ts serializes them), so there's never
// a second timer and the owner's labor never overlaps itself.
//
// Rules:
// - One owner timer. Starting work while it runs ends the running segment at that moment.
// - Each operation carries an opId: the same opId again returns the first answer and changes nothing.
// - Each operation may carry the time it happened (`at`), for a device that was offline. An operation
//   newer than the clock's last change applies as normal. An older one rewrites only the stretch from
//   its time to the next change the clock already knows about (the later change wins after that), and
//   the entries it touches are marked for review.
// - Owner labor never overlaps: a correction that would overlap is refused (or trims, when asked);
//   provisional entries (detected in Cabinet Studio) only fill time nothing else covers.
// - The CNC's run time is kept apart from the owner's labor, so an unattended run while the owner
//   assembles counts for both without double-counting the owner.
// - A forgotten timer is flagged, never stopped on its own: the owner says when work ended.
// - Entries already on the clock (imported from before) are kept exactly as they were.

export interface Store {
  get<T>(k: string): Promise<T | undefined>;
  put<T>(k: string, v: T): Promise<void>;
  delete(k: string): Promise<boolean | void>;
  list<T>(o: { prefix: string }): Promise<Map<string, T>>;
}

export type ActivityKind = 'production' | 'selling' | 'support' | 'overhead' | 'rework' | 'break' | 'machine';
export interface Activity { id: string; label: string; kind: ActivityKind; /** Charged to a customer project (else the shop's own time). */ project: boolean; archived?: boolean; /** Voice and Shortcut names besides the label ("face frames"). */ say?: string[] }

/** The activity list: ids are what entries keep (the clock's earlier tasks keep their ids), labels can change. */
export const DEFAULT_ACTIVITIES: Activity[] = [
  { id: 'Consultation', label: 'Consultation', kind: 'selling', project: true },
  { id: 'Estimating', label: 'Estimating', kind: 'selling', project: true },
  { id: 'Design & layout', label: 'Design', kind: 'production', project: true },
  { id: 'Engineering', label: 'Engineering', kind: 'production', project: true },
  { id: 'Material run', label: 'Purchasing', kind: 'support', project: true },
  { id: 'Material handling', label: 'Material handling', kind: 'support', project: true },
  { id: 'CNC programming', label: 'CNC programming', kind: 'production', project: true },
  { id: 'CNC setup', label: 'CNC setup', kind: 'production', project: true },
  { id: 'CNC loading', label: 'CNC loading and unloading', kind: 'production', project: true, say: ['loading', 'unloading'] },
  { id: 'Milling', label: 'Conventional machining', kind: 'production', project: true, say: ['milling', 'machining'] },
  { id: 'Face frames', label: 'Face frames', kind: 'production', project: true },
  { id: 'Casework', label: 'Assembly', kind: 'production', project: true, say: ['casework', 'assembly'] },
  { id: 'Doors & drawers', label: 'Doors and drawers', kind: 'production', project: true },
  { id: 'Finish prep', label: 'Sanding and prep', kind: 'production', project: true, say: ['sanding'] },
  { id: 'Finishing', label: 'Finishing', kind: 'production', project: true },
  { id: 'Delivery', label: 'Delivery', kind: 'support', project: true },
  { id: 'Install', label: 'Installation', kind: 'production', project: true, say: ['install'] },
  { id: 'Trim', label: 'Trim', kind: 'production', project: true },
  { id: 'Rework', label: 'Rework', kind: 'rework', project: true },
  { id: 'Marketing', label: 'Marketing', kind: 'overhead', project: false },
  { id: 'Admin', label: 'Business administration', kind: 'overhead', project: false, say: ['admin', 'office'] },
  { id: 'Software development', label: 'Software development', kind: 'overhead', project: false },
  { id: 'Shop maintenance', label: 'Shop maintenance', kind: 'overhead', project: false },
  { id: 'Equipment maintenance', label: 'Equipment maintenance', kind: 'overhead', project: false },
  { id: 'Other', label: 'Other', kind: 'overhead', project: false },
  // The clock's tasks from before, kept so their entries keep their meaning
  { id: 'Consult & estimate', label: 'Consult and estimate', kind: 'selling', project: true, archived: true },
  { id: 'CNC run (attended)', label: 'CNC run (attended)', kind: 'production', project: true, archived: true },
  { id: 'CNC runtime', label: 'CNC machine runtime', kind: 'machine', project: true },
];
/** The job for the shop's own time (marketing, the books, maintenance). */
export const SHOP_JOB = 'shop';

export type Source = 'desktop' | 'kiosk' | 'ios' | 'widget' | 'shortcut' | 'auto' | 'import' | 'manual';
export type EntryStatus = 'confirmed' | 'estimated' | 'provisional';
export interface Entry {
  id: string; jobId: string;
  /** The activity's id (the clock's "phase", as before). */
  phase: string;
  start: number; end: number; note?: string;
  source?: Source; status?: EntryStatus; device?: string;
  /** Made by the timer (rather than typed in): an offline change may rewrite it. */
  timer?: boolean;
  /** Changed by an operation that arrived late: worth a look. */
  review?: string;
  createdAt?: number; updatedAt?: number;
}
export interface ClockJob { id: string; name: string; /** A short identifier for the Lock Screen when names are hidden. */ code: string; client?: string; status: 'active' | 'done'; updatedAt: number }
export interface Timer { state: 'running' | 'paused'; jobId: string; activity: string; /** When this stretch of work began (running), or when the pause began (paused). */ since: number; /** When the work began, across pauses and switches, for "clocked in since". */ day: number; device?: string; source?: Source; paused?: 'break' | 'pause' }
export interface MachineState { jobId?: string; since: number; attended: boolean }
export interface MachineRun { id: string; jobId?: string; start: number; end: number; attended: boolean; source?: Source; createdAt?: number }
export interface Presence { id: string; kind: 'arrive' | 'depart'; place: 'shop' | 'jobsite'; jobId?: string; at: number; confirmed: boolean; source?: Source }
export interface Settings {
  activities: Activity[];
  favorites: string[];
  /** Cabinet Studio's activity detection. */
  auto: { enabled: boolean; idleMinutes: number; minMinutes: number; map: Record<string, string> };
  /** A timer running longer than this, or past the end of the day, is flagged. */
  maxHours: number;
  dayEnd: string;
  tz: string;
  /** What the Lock Screen and Live Activity show for a project: its name, or only its code. */
  lockScreen: 'name' | 'code';
  /** End-of-day reminder time, and location reminders, for the iPhone. */
  remindAt?: string;
  places: { id: string; name: string; lat: number; lon: number; radius: number; kind: 'shop' | 'jobsite'; jobId?: string }[];
  /** The operating periods to compare: when Cabinet Studio, the new shop and the CNC began. */
  periods: { studio?: string; shop?: string; cncEstablished?: string };
  updatedAt: number;
}
export const defaultSettings = (): Settings => ({
  activities: DEFAULT_ACTIVITIES, favorites: ['Casework', 'Face frames', 'Finishing', 'Install', 'CNC setup', 'Admin'],
  auto: { enabled: true, idleMinutes: 5, minMinutes: 3, map: { clients: 'Consultation', quote: 'Estimating', design: 'Design & layout', drawings: 'Engineering', cutlist: 'Engineering', faceframe: 'Engineering', parts: 'Engineering', furniture: 'Design & layout', render: 'Design & layout', money: 'Admin', dash: 'Admin', biz: 'Admin', job: 'Admin' } },
  maxHours: 10, dayEnd: '19:00', tz: 'America/New_York', lockScreen: 'name', places: [], periods: {}, updatedAt: 0,
});

export type OpName = 'start' | 'switchActivity' | 'switchJob' | 'pause' | 'break' | 'resume' | 'resumeLast' | 'stop';
const TIMER_OPS = new Set<OpName>(['start', 'switchActivity', 'switchJob', 'pause', 'break', 'resume', 'resumeLast', 'stop']);
export interface Op { opId: string; op: OpName; jobId?: string; activity?: string; at?: number; device?: string; source?: Source; note?: string }

interface Transition { at: number; op: OpName; jobId?: string; activity?: string; opId: string }
interface Meta { rev: number; last?: { jobId: string; activity: string }; lastChange: number; transitions: Transition[]; stoppedAt?: number }

const H = 36e5;
const SKEW = 2 * 60e3;
const month = (t: number) => new Date(t).toISOString().slice(0, 7);
export const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class ClockError extends Error { constructor(message: string, public status = 400, public detail?: unknown) { super(message); } }

/** The clock over a store. Callers serialize: one operation at a time. */
export class Clock {
  constructor(private s: Store, private now: () => number = Date.now) {}

  /* ---------- reading ---------- */
  private async meta(): Promise<Meta> { return (await this.s.get<Meta>('meta')) ?? { rev: 0, lastChange: 0, transitions: [] }; }
  async timer() { return (await this.s.get<Timer>('timer')) ?? null; }
  async settings(): Promise<Settings> {
    const v = await this.s.get<Settings>('settings');
    const d = defaultSettings();
    if (!v) return d;
    // Activities added to the defaults later appear for everyone; the owner's own edits stay
    const ids = new Set(v.activities.map((a) => a.id));
    return { ...d, ...v, auto: { ...d.auto, ...v.auto, map: { ...d.auto.map, ...v.auto?.map } }, activities: [...v.activities, ...d.activities.filter((a) => !ids.has(a.id))] };
  }
  async jobs(): Promise<ClockJob[]> { return [...(await this.s.list<ClockJob>({ prefix: 'j:' })).values()]; }
  async machine() { return (await this.s.get<MachineState>('machine')) ?? null; }
  async entries(from: number, to: number): Promise<Entry[]> {
    const out: Entry[] = [];
    const d = new Date(from); d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0);
    // The month before too: an entry is filed by its start
    d.setUTCMonth(d.getUTCMonth() - 1);
    for (; d.getTime() <= to; d.setUTCMonth(d.getUTCMonth() + 1)) for (const e of (await this.s.list<Entry>({ prefix: `e:${month(d.getTime())}:` })).values()) if (e.end > from && e.start < to) out.push(e);
    return out.sort((a, b) => a.start - b.start);
  }
  async runs(from: number, to: number): Promise<MachineRun[]> { return [...(await this.s.list<MachineRun>({ prefix: 'r:' })).values()].filter((r) => r.end > from && r.start < to).sort((a, b) => a.start - b.start); }
  async presence(from: number, to: number): Promise<Presence[]> { return [...(await this.s.list<Presence>({ prefix: 'p:' })).values()].filter((p) => p.at >= from && p.at < to).sort((a, b) => a.at - b.at); }

  /** Everything an interface shows, cheaply: the timer, last project and activity, jobs, activities, today, alerts. */
  async state(dayFrom?: number) {
    const [m, timer, settings, jobs, machine] = await Promise.all([this.meta(), this.timer(), this.settings(), this.jobs(), this.machine()]);
    const now = this.now();
    const from = dayFrom ?? startOfDay(now, settings.tz);
    const today = await this.entries(from, now + H);
    return { rev: m.rev, now, timer, last: m.last ?? null, machine, jobs: jobs.filter((j) => j.status === 'active').sort((a, b) => b.updatedAt - a.updatedAt), activities: settings.activities.filter((a) => !a.archived), favorites: settings.favorites, settings: publicSettings(settings), today, alerts: alerts(timer, settings, now) };
  }

  /* ---------- writing ---------- */
  private async bump(m: Meta, change: number) { m.rev++; m.lastChange = Math.max(m.lastChange, change); m.transitions = m.transitions.filter((t) => t.at > this.now() - 72 * H).slice(-400); await this.s.put('meta', m); }
  private async putEntry(e: Entry) {
    const old = await this.s.get<string>(`i:${e.id}`);
    const key = `e:${month(e.start)}:${e.id}`;
    if (old && old !== key) await this.s.delete(old);
    await this.s.put(key, e);
    await this.s.put(`i:${e.id}`, key);
  }
  private async dropEntry(id: string) { const k = await this.s.get<string>(`i:${id}`); if (k) { await this.s.delete(k); await this.s.delete(`i:${id}`); } }
  async entry(id: string) { const k = await this.s.get<string>(`i:${id}`); return k ? ((await this.s.get<Entry>(k)) ?? null) : null; }

  /** Run an operation once: the same opId returns what it returned the first time. */
  async once<T>(opId: string | undefined, run: () => Promise<T>): Promise<T> {
    if (typeof opId !== 'string' || !/^[A-Za-z0-9_.:-]{6,80}$/.test(opId)) throw new ClockError('Each change needs an opId (6 to 80 letters, digits, - _ . :).');
    const done = await this.s.get<{ at: number; result: T }>(`o:${opId}`);
    if (done) return done.result;
    const result = await run();
    await this.s.put(`o:${opId}`, { at: this.now(), result });
    return result;
  }
  /** Forget answers to operations older than 30 days (the store stays small). */
  async prune() { const cut = this.now() - 30 * 864e5; for (const [k, v] of await this.s.list<{ at: number }>({ prefix: 'o:' })) if (v.at < cut) await this.s.delete(k); }

  private async activity(id: string | undefined) {
    const s = await this.settings();
    const a = s.activities.find((x) => x.id === id || x.label.toLowerCase() === String(id ?? '').toLowerCase() || x.say?.includes(String(id ?? '').toLowerCase()));
    if (!a) throw new ClockError(`No activity “${id}”.`);
    if (a.kind === 'machine') throw new ClockError('The CNC’s run time is kept on its own (machine start and stop), not on the owner’s clock.');
    return a;
  }
  private async job(id: string | undefined, a: Activity) {
    const jid = id || (a.project ? '' : SHOP_JOB);
    if (!jid) throw new ClockError('Pick a project for this activity.');
    if (jid === SHOP_JOB) return SHOP_JOB;
    if (!(await this.s.get<ClockJob>(`j:${jid}`))) throw new ClockError('That project isn’t on the clock.', 404);
    return jid;
  }

  /** Close the running stretch at `at` as an entry (never over anything already there). */
  private async close(t: Timer, at: number, by: Op) {
    if (t.state !== 'running' || at - t.since < 1000) return;
    await this.fill({ id: uid('e'), jobId: t.jobId, phase: t.activity, start: t.since, end: at, source: t.source ?? by.source, device: t.device ?? by.device, status: 'confirmed', timer: true, createdAt: this.now() });
  }
  /** Add an entry into whatever time is free between start and end (split around anything there). */
  private async fill(e: Entry, review?: string) {
    const taken = (await this.entries(e.start, e.end)).filter((x) => x.id !== e.id);
    let pieces: [number, number][] = [[e.start, e.end]];
    for (const x of taken) pieces = pieces.flatMap(([a, b]) => (x.end <= a || x.start >= b ? [[a, b]] : [...(x.start > a ? [[a, x.start]] : []), ...(x.end < b ? [[x.end, b]] : [])]) as [number, number][]);
    pieces = pieces.filter(([a, b]) => b - a >= 1000);
    for (let i = 0; i < pieces.length; i++) await this.putEntry({ ...e, id: i ? uid('e') : e.id, start: pieces[i][0], end: pieces[i][1], ...(review ? { review } : {}), updatedAt: this.now() });
    return pieces.length;
  }

  /** Start, switch, pause, take a break, resume, stop. */
  async apply(op: Op) {
    return this.once(op.opId, async () => {
      if (!TIMER_OPS.has(op.op)) throw new ClockError('Unknown timer operation.');
      if (op.at !== undefined && !Number.isFinite(op.at)) throw new ClockError('Invalid timer timestamp.');
      if ((op.activity !== undefined && typeof op.activity !== 'string') || (op.jobId !== undefined && typeof op.jobId !== 'string')) throw new ClockError('Invalid project or activity.');
      const now = this.now();
      const m = await this.meta();
      let at = Math.min(op.at ?? now, now);
      if (op.at != null && op.at > now + SKEW) at = now;
      if (at < now - 14 * 864e5) throw new ClockError('That change is more than two weeks old: correct the day on the timeline instead.');
      const t = await this.timer();
      const lastT = Math.max(t?.since ?? 0, m.stoppedAt ?? 0, ...m.transitions.map((x) => x.at));
      if (at < lastT) { const r = await this.late(op, at, m); return { ...r, state: await this.state() }; }
      const resolved = await this.target(op, t, m);
      // Already doing exactly that: nothing changes
      if (typeof resolved === 'object' && t?.state === 'running' && t.jobId === resolved.jobId && t.activity === resolved.activity) return { ok: true, unchanged: true, state: await this.state() };
      if (t) await this.close(t, at, op);
      if (resolved === 'stop') {
        await this.s.delete('timer'); m.stoppedAt = at;
      } else if (resolved === 'pause' || resolved === 'break') {
        if (!t) throw new ClockError('The clock isn’t running.', 409);
        await this.s.put('timer', { ...t, state: 'paused', since: at, paused: resolved === 'break' ? 'break' : 'pause' } satisfies Timer);
      } else {
        const next: Timer = { state: 'running', jobId: resolved.jobId, activity: resolved.activity, since: at, day: t?.day ?? at, device: op.device, source: op.source };
        await this.s.put('timer', next);
        m.last = { jobId: next.jobId, activity: next.activity };
      }
      m.transitions.push({ at, op: op.op, jobId: resolved === 'stop' || resolved === 'pause' || resolved === 'break' ? undefined : resolved.jobId, activity: resolved === 'stop' || resolved === 'pause' || resolved === 'break' ? undefined : resolved.activity, opId: op.opId });
      await this.bump(m, at);
      return { ok: true, state: await this.state() };
    });
  }
  /** What an operation means now: the job and activity to work on, or a pause or stop. */
  private async target(op: Op, t: Timer | null, m: Meta): Promise<{ jobId: string; activity: string } | 'stop' | 'pause' | 'break'> {
    switch (op.op) {
      case 'stop': if (!t) throw new ClockError('The clock isn’t running.', 409); return 'stop';
      case 'pause': case 'break': if (!t || t.state !== 'running') throw new ClockError(t ? 'Already paused.' : 'The clock isn’t running.', 409); return op.op;
      case 'resume': if (!t) return this.target({ ...op, op: 'resumeLast' }, t, m); return { jobId: t.jobId, activity: t.activity };
      case 'resumeLast': { const l = t ?? m.last; if (!l) throw new ClockError('Nothing to resume yet: pick a project and an activity.', 409); return { jobId: l.jobId, activity: l.activity }; }
      case 'switchActivity': {
        // The project carries on: only the activity changes (a shop-only activity goes to the shop's own time)
        const a = await this.activity(op.activity);
        const cur = t?.jobId ?? m.last?.jobId;
        return { jobId: a.project ? await this.job(op.jobId ?? (cur === SHOP_JOB ? undefined : cur), a) : SHOP_JOB, activity: a.id };
      }
      case 'switchJob': {
        const a = await this.activity(op.activity ?? t?.activity ?? m.last?.activity);
        if (!a.project && op.jobId !== SHOP_JOB) throw new ClockError('Pick an activity for this project.');
        return { jobId: a.project ? await this.job(op.jobId, a) : SHOP_JOB, activity: a.id };
      }
      case 'start': { const a = await this.activity(op.activity ?? t?.activity ?? m.last?.activity); return { jobId: a.project ? await this.job(op.jobId ?? t?.jobId ?? m.last?.jobId, a) : SHOP_JOB, activity: a.id }; }
    }
    throw new ClockError(`Unknown operation ${op.op}.`);
  }
  /** An operation from before the clock's last change: rewrite only the stretch up to the next change it knows of. */
  private async late(op: Op, at: number, m: Meta) {
    const next = Math.min(...[...m.transitions.map((x) => x.at), (await this.timer())?.since ?? Infinity, m.stoppedAt ?? Infinity].filter((x) => x > at), this.now());
    const note = `Changed afterwards by ${op.device ?? op.source ?? 'a device'} (offline): ${op.op}${op.activity ? ` ${op.activity}` : ''}`;
    // What was being done just before: the stretch this one splits
    const before = (await this.entries(at - 1, at + 1)).find((e) => e.start < at && e.end > at && e.timer) ?? (await this.entries(at - 864e5, at)).filter((e) => e.timer && e.end <= at + 1000).pop();
    let target: { jobId: string; phase: string } | undefined;
    if (op.op !== 'stop' && op.op !== 'pause' && op.op !== 'break') {
      const resume = op.op === 'resume' || op.op === 'resumeLast';
      const a = await this.activity(op.activity ?? before?.phase ?? (resume || op.op === 'switchJob' ? m.last?.activity : undefined));
      const carriesProject = op.op === 'switchActivity' || resume;
      if (op.op === 'switchJob' && !a.project && op.jobId !== SHOP_JOB) throw new ClockError('Pick an activity for this project.');
      target = {
        jobId: a.project ? await this.job(op.jobId ?? before?.jobId ?? (carriesProject ? m.last?.jobId : undefined), a) : SHOP_JOB,
        phase: a.id,
      };
    }
    const covered = (await this.entries(at, next)).filter((e) => e.timer);
    for (const e of covered) {
      if (e.start < at) await this.putEntry({ ...e, end: at, review: note, updatedAt: this.now() });
      if (e.end > next) await this.putEntry({ ...e, id: e.start < at ? uid('e') : e.id, start: next, review: note, updatedAt: this.now() });
      else if (e.start >= at) await this.dropEntry(e.id);
    }
    const added = target ? await this.fill({ id: uid('e'), ...target, start: at, end: next, source: op.source, device: op.device, status: 'confirmed', timer: true, createdAt: this.now() }, note) : 0;
    m.transitions.push({ at, op: op.op, jobId: op.jobId, activity: op.activity, opId: op.opId });
    m.transitions.sort((a, b) => a.at - b.at);
    await this.bump(m, at);
    return { ok: true, late: true, rewrote: { from: at, to: next, entries: covered.length, added } };
  }

  /** Several operations from a device that was offline, oldest first. Each is applied once (by its opId). */
  async sync(ops: Op[], apply: (op: Op) => Promise<unknown> = (op) => this.apply(op)) {
    const results: { opId: string; ok: boolean; error?: string }[] = [];
    const timestamp = (op: Op) => Number.isFinite(op.at) ? (op.at ?? 0) : 0;
    for (const op of [...ops].sort((a, b) => timestamp(a) - timestamp(b))) {
      try { await apply(op); results.push({ opId: op.opId, ok: true }); }
      catch (e) {
        // A storage failure is retryable. The client must keep its queue and replay any already committed IDs.
        if (!(e instanceof ClockError) || e.status >= 500) throw e;
        results.push({ opId: op.opId, ok: false, error: e.message });
      }
    }
    return { results, state: await this.state() };
  }

  /**
   * Correct an entry, or add one. `mode`: refuse (the default) an overlap with other owner labor;
   * trim the others to make room; or fit this one into the free time.
   */
  async saveEntry(opId: string, e: Partial<Entry> & { start: number; end: number; jobId: string; phase: string }, mode: 'refuse' | 'trim' | 'fit' = 'refuse', by: { source?: Source; device?: string } = {}) {
    return this.once(opId, async () => {
      if (!(e.end > e.start)) throw new ClockError('An entry has to end after it starts.');
      if (e.end - e.start > 24 * H) throw new ClockError('An entry can’t be longer than a day.');
      const a = (await this.settings()).activities.find((x) => x.id === e.phase);
      if (!a || a.kind === 'machine' || a.kind === 'break') throw new ClockError(`No owner activity “${e.phase}”.`);
      if (e.jobId !== SHOP_JOB && !(await this.s.get(`j:${e.jobId}`))) throw new ClockError('That project isn’t on the clock.', 404);
      const prev = e.id ? await this.entry(e.id) : null;
      const t = await this.timer();
      if (t?.state === 'running' && e.end > t.since && e.start < this.now()) throw new ClockError('That overlaps the timer that’s running now. Stop or switch it first.', 409);
      const next: Entry = { ...prev, ...e, id: e.id ?? uid('e'), source: e.source ?? prev?.source ?? by.source ?? 'manual', status: e.status ?? (prev?.status === 'provisional' ? 'confirmed' : prev?.status) ?? 'confirmed', device: prev?.device ?? by.device, createdAt: prev?.createdAt ?? this.now(), updatedAt: this.now() } as Entry;
      if (next.review && !e.review) delete next.review;
      const others = (await this.entries(next.start, next.end)).filter((x) => x.id !== next.id && x.end > next.start && x.start < next.end);
      if (others.length && mode === 'refuse') throw new ClockError('That overlaps other time on the clock.', 409, others);
      if (mode === 'fit') { await this.dropEntry(next.id); await this.fill(next); }
      else {
        for (const x of others) {
          if (x.start < next.start && x.end > next.end) { await this.putEntry({ ...x, end: next.start, updatedAt: this.now() }); await this.putEntry({ ...x, id: uid('e'), start: next.end, updatedAt: this.now() }); }
          else if (x.start < next.start) await this.putEntry({ ...x, end: next.start, updatedAt: this.now() });
          else if (x.end > next.end) await this.putEntry({ ...x, start: next.end, updatedAt: this.now() });
          else await this.dropEntry(x.id);
        }
        await this.putEntry(next);
      }
      const m = await this.meta(); await this.bump(m, this.now());
      return { ok: true, entry: await this.entry(next.id) ?? next };
    });
  }
  async deleteEntry(opId: string, id: string) {
    return this.once(opId, async () => { await this.dropEntry(id); const m = await this.meta(); await this.bump(m, this.now()); return { ok: true }; });
  }
  /** Assign many at once: a project, an activity, or confirm them. */
  async assign(opId: string, ids: string[], patch: { jobId?: string; phase?: string; status?: EntryStatus }) {
    return this.once(opId, async () => {
      if (patch.jobId && patch.jobId !== SHOP_JOB && !(await this.s.get(`j:${patch.jobId}`))) throw new ClockError('That project isn’t on the clock.', 404);
      if (patch.phase && !(await this.settings()).activities.some((a) => a.id === patch.phase && a.kind !== 'machine' && a.kind !== 'break')) throw new ClockError(`No owner activity “${patch.phase}”.`);
      let n = 0;
      for (const id of ids.slice(0, 500)) { const e = await this.entry(id); if (!e) continue; const next = { ...e, ...patch, updatedAt: this.now() }; if (patch.status === 'confirmed') delete next.review; await this.putEntry(next); n++; }
      const m = await this.meta(); await this.bump(m, this.now());
      return { ok: true, changed: n };
    });
  }

  /** Time detected in Cabinet Studio: provisional, and only where nothing else is on the clock. */
  async provisional(opId: string, list: { jobId: string; phase: string; start: number; end: number; note?: string }[], device?: string) {
    return this.once(opId, async () => {
      const t = await this.timer();
      let added = 0;
      for (const x of list.slice(0, 200)) {
        if (!(x.end > x.start)) continue;
        const end = t?.state === 'running' ? Math.min(x.end, t.since) : x.end;
        if (end - x.start < 60e3) continue;
        const jobId = x.jobId === SHOP_JOB || (await this.s.get(`j:${x.jobId}`)) ? x.jobId : SHOP_JOB;
        added += await this.fill({ id: uid('e'), jobId, phase: x.phase, start: x.start, end, note: x.note, source: 'auto', status: 'provisional', device, createdAt: this.now() });
      }
      const m = await this.meta(); await this.bump(m, this.now());
      return { ok: true, added };
    });
  }

  /** The CNC's run time, apart from the owner's: start and stop (or a run typed in). */
  async machineOp(opId: string, op: 'start' | 'stop' | 'add' | 'delete', o: { jobId?: string; attended?: boolean; at?: number; source?: Source; start?: number; end?: number; id?: string } = {}) {
    return this.once(opId, async () => {
      if (op === 'add') {
        if (!(Number(o.end) > Number(o.start))) throw new ClockError('A run has to end after it starts.');
        const id = uid('r');
        await this.s.put(`r:${id}`, { id, ...(o.jobId ? { jobId: o.jobId } : {}), start: Number(o.start), end: Number(o.end), attended: !!o.attended, source: o.source, createdAt: this.now() } satisfies MachineRun);
        const m = await this.meta(); await this.bump(m, this.now());
        return { ok: true, id };
      }
      if (op === 'delete') { await this.s.delete(`r:${o.id}`); const m = await this.meta(); await this.bump(m, this.now()); return { ok: true }; }
      const at = Math.min(o.at ?? this.now(), this.now());
      const cur = await this.machine();
      if (op === 'start') {
        if (cur) await this.s.put(`r:${uid('r')}`, { id: uid('r'), jobId: cur.jobId, start: cur.since, end: at, attended: cur.attended, source: o.source, createdAt: this.now() } satisfies MachineRun);
        await this.s.put('machine', { jobId: o.jobId, since: at, attended: !!o.attended } satisfies MachineState);
      } else {
        if (!cur) throw new ClockError('The CNC isn’t running.', 409);
        const id = uid('r');
        await this.s.put(`r:${id}`, { id, jobId: cur.jobId, start: cur.since, end: at, attended: cur.attended, source: o.source, createdAt: this.now() } satisfies MachineRun);
        await this.s.delete('machine');
      }
      const m = await this.meta(); await this.bump(m, at);
      return { ok: true, machine: await this.machine() };
    });
  }

  /** An arrival or departure (from the iPhone's location reminder): recorded only when the owner confirms it. */
  async presenceOp(opId: string, p: Omit<Presence, 'id'>) {
    return this.once(opId, async () => {
      if (!p.confirmed) return { ok: true, recorded: false };
      const id = uid('p');
      await this.s.put(`p:${id}`, { ...p, id });
      const m = await this.meta(); await this.bump(m, p.at);
      return { ok: true, recorded: true };
    });
  }

  /** Cabinet Studio's shop jobs, for every device to pick from (names, codes; no prices). */
  async syncJobs(list: { id: string; name: string; code?: string; client?: string; status: 'active' | 'done' }[]) {
    const have = new Map((await this.jobs()).map((j) => [j.id, j]));
    let n = 0;
    for (const j of list.slice(0, 500)) {
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(j.id) || j.id === SHOP_JOB) continue;
      const next: ClockJob = { id: j.id, name: String(j.name).slice(0, 80), code: String(j.code || codeOf(j.name, j.id)).slice(0, 12), ...(j.client ? { client: String(j.client).slice(0, 60) } : {}), status: j.status === 'done' ? 'done' : 'active', updatedAt: have.get(j.id)?.updatedAt ?? this.now() };
      const old = have.get(j.id);
      if (old && old.name === next.name && old.code === next.code && old.status === next.status && old.client === next.client) continue;
      await this.s.put(`j:${j.id}`, { ...next, updatedAt: this.now() }); n++;
    }
    if (n) { const m = await this.meta(); await this.bump(m, this.now()); }
    return { ok: true, changed: n };
  }

  async saveSettings(patch: Partial<Settings>) {
    const cur = await this.settings();
    const next: Settings = { ...cur, ...patch, auto: { ...cur.auto, ...patch.auto }, updatedAt: this.now() };
    if (!next.activities.length || next.activities.some((a) => !a.id || !a.label)) throw new ClockError('Every activity needs an id and a label.');
    // An activity in use is archived, never removed, so its entries keep their meaning
    for (const a of cur.activities) if (!next.activities.some((x) => x.id === a.id)) next.activities.push({ ...a, archived: true });
    await this.s.put('settings', next);
    const m = await this.meta(); await this.bump(m, this.now());
    return next;
  }

  /** Bring entries in from before (Cabinet Studio's own database, a backup): by id, kept as they were. */
  async importEntries(list: Entry[], runs: MachineRun[] = []) {
    let added = 0, replaced = 0;
    for (const e of list) {
      if (!e?.id || !(e.end > e.start)) continue;
      const cur = await this.entry(e.id);
      const next: Entry = { source: 'import', status: 'confirmed', ...e };
      if (cur && JSON.stringify(cur) === JSON.stringify(next)) continue;
      await this.putEntry(next);
      if (cur) replaced++; else added++;
    }
    for (const r of runs) if (r?.id && !(await this.s.get(`r:${r.id}`))) { await this.s.put(`r:${r.id}`, r); added++; }
    const m = await this.meta(); await this.bump(m, this.now());
    return { ok: true, added, replaced };
  }
  /** Everything, for a backup. */
  async exportAll() {
    const entries = [...(await this.s.list<Entry>({ prefix: 'e:' })).values()];
    return { kind: 'shop-clock', at: this.now(), entries, runs: [...(await this.s.list<MachineRun>({ prefix: 'r:' })).values()], presence: [...(await this.s.list<Presence>({ prefix: 'p:' })).values()], jobs: await this.jobs(), settings: await this.settings(), timer: await this.timer(), machine: await this.machine() };
  }
  /** Every ending of a change: the revision, for devices to see if they're current. */
  async rev() { return (await this.meta()).rev; }
}

/** The settings devices see (no locations unless they need them: the iPhone does). */
export const publicSettings = (s: Settings) => ({ auto: s.auto, maxHours: s.maxHours, dayEnd: s.dayEnd, tz: s.tz, lockScreen: s.lockScreen, remindAt: s.remindAt, places: s.places, periods: s.periods });

/** A short project code from its name ("Smith Kitchen" → "SMI-4F2"), for a Lock Screen that hides names. */
export function codeOf(name: string, id: string) {
  const letters = name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'JOB';
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${letters}-${(h % 4096).toString(16).toUpperCase().padStart(3, '0')}`;
}

/** Midnight in the shop's time zone, before `t`. */
export function startOfDay(t: number, tz: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map((p) => [p.type, p.value]));
  const sinceMidnight = ((+parts.hour * 60 + +parts.minute) * 60 + +parts.second) * 1000 + (t % 1000);
  return t - sinceMidnight;
}
const localMinutes = (t: number, tz: string) => Math.round((t - startOfDay(t, tz)) / 6e4);

/** What a device should point out: a forgotten timer (too long, past the end of the day, or since yesterday), a long pause. */
export function alerts(t: Timer | null, s: Settings, now: number) {
  const out: { kind: 'forgotten' | 'past-day-end' | 'overnight' | 'long-pause'; text: string; since: number }[] = [];
  if (!t) return out;
  const [eh, em] = s.dayEnd.split(':').map(Number);
  const midnight = startOfDay(now, s.tz);
  if (t.state === 'running') {
    if (now - t.since > s.maxHours * H) out.push({ kind: 'forgotten', text: `Running for ${Math.round((now - t.since) / H)} hours: still working?`, since: t.since });
    else if (t.since < midnight) out.push({ kind: 'overnight', text: 'Running since yesterday: when did work stop?', since: t.since });
    else if (localMinutes(now, s.tz) > eh * 60 + (em || 0)) out.push({ kind: 'past-day-end', text: `Still running after ${s.dayEnd}.`, since: t.since });
  } else if (now - t.since > 2 * H) out.push({ kind: 'long-pause', text: `Paused for ${Math.round((now - t.since) / H)} hours: clock out?`, since: t.since });
  return out;
}
