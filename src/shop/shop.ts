import { setShopHeight } from '../model/quote';
// Shop Clock, built in: jobs, a clock-in timer by task, time entries and a to-do list per job.
// Kept in the artifact's shared database so the shop phone and the office computer see the same
// clock; falls back to this browser's storage where the database isn't available.
import { create } from 'zustand';
import { uid } from '../model/defaults';

export const PHASES = ['Design & layout', 'Material run', 'Milling', 'Casework', 'Doors & drawers', 'Finishing', 'Install', 'Trim', 'Other', 'Consult & estimate', 'CNC setup', 'CNC run (attended)', 'Finish prep', 'Admin', 'Rework'] as const;
export type Phase = (typeof PHASES)[number];

export interface ShopJob {
  id: string;
  name: string;
  client: string;
  /** Quoted price. */
  quote: number;
  /** What the job's materials (and any painter) cost the shop. */
  materials: number;
  estHours: number;
  /** The quote's labor estimate split by task, so actual time can be checked against it. */
  estByPhase?: Partial<Record<Phase, number>>;
  status: 'active' | 'done';
  /** The job's key (its client folder's Dropbox id, or its design's id), tying it to purchases, costs and the schedule. */
  jobKey?: string;
  /** Every cost recorded: the actual profit is final. */
  costingDone?: boolean;
  createdAt: number;
  notes?: string;
}
/** A labor entry. `phase` is the activity's id (the clock's tasks, and the activities added since). */
export interface Entry {
  id: string; jobId: string; phase: Phase | string; start: number; end: number; note?: string;
  /** On the portal's clock: where it came from, whether it's confirmed, estimated or detected (provisional), and a note when an offline change rewrote it. */
  source?: string; status?: 'confirmed' | 'estimated' | 'provisional'; review?: string; device?: string;
}
export interface Timer { jobId: string; phase: Phase | string; start: number }
export interface Todo { id: string; jobId: string; text: string; done: boolean; createdAt: number }
/**
 * The shop's price book: plywood by the sheet at each thickness, lumber by the board foot. Shared
 * by every job and device; a job keeps the prices it was quoted with until they're updated.
 */
export interface PriceItem {
  id: string;
  kind: 'plywood' | 'lumber';
  name: string;
  /** Plywood: $ per 4x8 sheet before tax, by thickness as written ("3/4\""). */
  sheet?: Record<string, number>;
  /** Lumber: $ per board foot, for tops and glue-ups. */
  perBF?: number;
  /** Lumber: $ per lineal foot of surfaced board by exact size ("3/4 x 5-1/2"), over A&M's list price. */
  perLF?: Record<string, number>;
  updatedAt: number;
  /** One of the shop's starting entries (it can be re-priced, not removed). */
  builtin?: boolean;
}

/** A cabinet saved to use again: the whole cabinet as built, minus where it stood. */
/** A cabinet saved to reuse; with `assembly`, several (cab is then its first, for older copies of the app). */
export interface SavedCabinet { id: string; name: string; note?: string; cab: import('../model/types').Cabinet; assembly?: import('../model/assembly').Assembly; updatedAt: number }
/** A piece of plywood kept for a later job. */
export interface StockOffcut { id: string; material: string; thickness: number; l: number; w: number; from: string; at: number; usedBy?: string }

interface ShopState {
  mode: 'loading' | 'db' | 'local';
  jobs: Record<string, ShopJob>;
  entries: Record<string, Entry>;
  todos: Record<string, Todo>;
  timer: Timer | null;
  rate: number;
  /** Edits and additions to the price book, by id; the built-in entries fill in the rest. */
  prices: Record<string, PriceItem>;
  error: string | null;
  canExport: boolean;
  /** Custom parts drawn in the part builder (corbels, brackets...), shared by every job. */
  parts: Record<string, import('../model/customParts').CustomPart>;
  /** Furniture designs from the furniture builder, shared by every job. */
  furniture: Record<string, import('../model/furnitureDesign').FurnitureDesign>;
  /** Cabinets saved from jobs to use again (the shop's own catalog), shared by every job. */
  cabinets: Record<string, SavedCabinet>;
  /** Drawing templates (drawings/templates.ts): the owner's preferred set settings, applied to any job. */
  templates: Record<string, import('../drawings/templates').DrawingTemplate>;
  /** Plywood offcuts kept from earlier jobs, used first by the cut diagrams. */
  offcuts: Record<string, StockOffcut>;
  /** A design Claude put in the app's inbox to open (inbox/design: name, at, project as JSON text; or profiles as JSON text to merge into the open design) */
  sent: { name: string; at: number; text: string; kind: 'project' | 'profiles' } | null;
  /** The CNC: its tool library, cutting settings and controller, the same for every job. */
  machine: Partial<import('../model/toolpath').CamSettings> | null;
  /** Prices and hours for work at height (staging, floor protection), the same for every job. */
  height: Partial<import('../model/quote').HeightSettings> | null;
  /** When each job's payments are expected, set by hand on the Money tab: by client folder id, then payment key → YYYY-MM-DD. */
  expected: Record<string, Record<string, string>>;
  /** Purchase records (model/procurement.ts), by id. */
  purchases: Record<string, import('../model/procurement').Purchase>;
  /** Expenses and bills (model/ledger.ts), by id. */
  expenses: Record<string, import('../model/ledger').Expense>;
  /** Each job's summary for the dashboard (model/dashboard.ts), by job key. */
  summaries: Record<string, import('../model/dashboard').ProjectSummary>;
  /** Planned weeks for each job's phases (model/capacity.ts), by job key. */
  plans: Record<string, import('../model/capacity').JobPlan>;
  /** The shop's direct labor cost and overhead, apart from what customers are billed. */
  costs: Partial<import('../model/ledger').CostSettings> | null;
  /** Hours a week for shop work and installs, and suppliers' lead times. */
  capacity: Partial<import('../model/capacity').Capacity> | null;
  /** The CNC's run time (model/ownerTime.ts), by id. */
  runs: Record<string, import('../model/ownerTime').MachineRun>;
  /** Manufacturing-only orders (model/production.ts), by id. */
  orders: Record<string, import('../model/production').ProductionOrder>;
  /** Shop expansion scenarios (model/expansion.ts), by id. */
  scenarios: Record<string, import('../model/expansion').Scenario>;
  /** The owner's hours, the CNC's hours, cash on hand and the revenue target. */
  owner: Partial<import('../model/ownerTime').OwnerSettings> | null;
  /** The financial baseline from QuickBooks (model/finance.ts). */
  baseline: import('../model/finance').Baseline | null;
  /** Uncategorized posted purchases under review, from the financial connector (model/expenseReview.ts). */
  expenseReview: import('../model/expenseReview').ExpenseReview | null;
  /** Where the clock lives: this artifact's database (as before) or the portal, shared with the kiosk and the iPhone. */
  clock: { authority: 'local' | 'portal'; available?: boolean; state?: import('../portal').ClockState; error?: string; notice?: string; checkedAt?: number; presence?: import('../portal').Presence[] };
}

export const useShop = create<ShopState>(() => ({ mode: 'loading', jobs: {}, entries: {}, todos: {}, timer: null, rate: 75, prices: {}, parts: {}, furniture: {}, cabinets: {}, templates: {}, offcuts: {}, error: null, canExport: false, sent: null, machine: null, height: null, expected: {}, purchases: {}, expenses: {}, summaries: {}, plans: {}, costs: null, capacity: null, runs: {}, orders: {}, scenarios: {}, owner: null, baseline: null, expenseReview: null, clock: { authority: 'local' } }));

type Db = {
  doc(path: string): { set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void>; onSnapshot(n: (s: { exists: boolean; data(): Record<string, unknown> | undefined }) => void, e?: (err: { code: string }) => void): () => void };
  collection(path: string): { onSnapshot(n: (s: { docs: { id: string; data(): Record<string, unknown> | undefined }[] }) => void, e?: (err: { code: string }) => void): () => void };
};
type Downloads = { save(r: { filename: string; data: string }): Promise<unknown> };

let db: Db | null = null;
let downloads: Downloads | null = null;
let started = false;
const LKEY = 'cabinet-studio.shop.v1';

function saveLocal() {
  const s = useShop.getState();
  try { localStorage.setItem(LKEY, JSON.stringify({ jobs: s.jobs, entries: s.entries, todos: s.todos, timer: s.timer, rate: s.rate, prices: s.prices, parts: s.parts, furniture: s.furniture, cabinets: s.cabinets, templates: s.templates, offcuts: s.offcuts, machine: s.machine, height: s.height, expected: s.expected, purchases: s.purchases, expenses: s.expenses, summaries: s.summaries, plans: s.plans, costs: s.costs, capacity: s.capacity, runs: s.runs, orders: s.orders, scenarios: s.scenarios, owner: s.owner, baseline: s.baseline, expenseReview: s.expenseReview })); } catch { /* storage blocked */ }
}
function loadLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(LKEY) || 'null');
    if (d) useShop.setState({ jobs: d.jobs ?? {}, entries: d.entries ?? {}, todos: d.todos ?? {}, timer: d.timer ?? null, rate: d.rate ?? 75, prices: d.prices ?? {}, parts: d.parts ?? {}, furniture: d.furniture ?? {}, cabinets: d.cabinets ?? {}, templates: d.templates ?? {}, offcuts: d.offcuts ?? {}, machine: d.machine ?? null, height: d.height ?? null, expected: d.expected ?? {}, purchases: d.purchases ?? {}, expenses: d.expenses ?? {}, summaries: d.summaries ?? {}, plans: d.plans ?? {}, costs: d.costs ?? null, capacity: d.capacity ?? null, runs: d.runs ?? {}, orders: d.orders ?? {}, scenarios: d.scenarios ?? {}, owner: d.owner ?? null, baseline: d.baseline ?? null, expenseReview: d.expenseReview ?? null });
    setShopHeight(d.height);
  } catch { /* storage blocked */ }
}

const lostConnection = () => useShop.setState({ error: 'Lost the connection to the shop clock. Reload the page to reconnect.' });

/** Start once: subscribe to the shared database, or load this browser's copy. */
export async function startShop() {
  if (started) return;
  started = true;
  // This browser already moved the clock: say so before anything else renders, so the move is never offered again
  try { if (localStorage.getItem('cabinet-studio.clock.authority') === 'portal') { useShop.setState((x) => ({ clock: { ...x.clock, authority: 'portal' } })); void import('./clockSync').then((c) => c.startPortalClock()); } } catch { /* storage blocked */ }
  const claude = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
  try {
    if (claude?.use) {
      db = (await claude.use('db')) as Db | null;
      downloads = (await claude.use('downloads')) as Downloads | null;
    }
  } catch { db = null; }
  useShop.setState({ canExport: !!downloads });
  if (!db) {
    loadLocal();
    useShop.setState({ mode: 'local' });
    return;
  }
  const toMap = <T,>(docs: { id: string; data(): Record<string, unknown> | undefined }[]) =>
    Object.fromEntries(docs.map((d) => [d.id, { ...(d.data() as object), id: d.id } as T]));
  db.collection('jobs').onSnapshot((s) => useShop.setState({ jobs: toMap<ShopJob>(s.docs), mode: 'db' }), lostConnection);
  db.collection('entries').onSnapshot((s) => useShop.setState({ entries: toMap<Entry>(s.docs) }), lostConnection);
  db.collection('todos').onSnapshot((s) => useShop.setState({ todos: toMap<Todo>(s.docs) }), lostConnection);
  db.collection('expected').onSnapshot((s) => useShop.setState({ expected: Object.fromEntries(s.docs.map((d) => [String(d.data()?.folderId ?? d.id), (d.data()?.dates ?? {}) as Record<string, string>])) }), () => {});
  db.collection('prices').onSnapshot((s) => useShop.setState({ prices: toMap<PriceItem>(s.docs) }), lostConnection);
  db.collection('parts').onSnapshot((s) => useShop.setState({ parts: toMap<import('../model/customParts').CustomPart>(s.docs) }), lostConnection);
  db.collection('furniture').onSnapshot((s) => useShop.setState({ furniture: toMap<import('../model/furnitureDesign').FurnitureDesign>(s.docs) }), lostConnection);
  db.collection('cabinets').onSnapshot((s) => useShop.setState({ cabinets: toMap<SavedCabinet>(s.docs) }), lostConnection);
  db.collection('templates').onSnapshot((s) => useShop.setState({ templates: toMap<import('../drawings/templates').DrawingTemplate>(s.docs) }), () => {});
  db.collection('offcuts').onSnapshot((s) => useShop.setState({ offcuts: toMap<StockOffcut>(s.docs) }), lostConnection);
  db.collection('purchases').onSnapshot((s) => useShop.setState({ purchases: toMap<import('../model/procurement').Purchase>(s.docs) }), lostConnection);
  db.collection('expenses').onSnapshot((s) => useShop.setState({ expenses: toMap<import('../model/ledger').Expense>(s.docs) }), lostConnection);
  db.collection('summaries').onSnapshot((s) => useShop.setState({ summaries: toMap<import('../model/dashboard').ProjectSummary>(s.docs) }), lostConnection);
  db.collection('plans').onSnapshot((s) => useShop.setState({ plans: toMap<import('../model/capacity').JobPlan>(s.docs) }), lostConnection);
  db.collection('runs').onSnapshot((s) => useShop.setState({ runs: toMap<import('../model/ownerTime').MachineRun>(s.docs) }), lostConnection);
  db.collection('orders').onSnapshot((s) => useShop.setState({ orders: toMap<import('../model/production').ProductionOrder>(s.docs) }), lostConnection);
  db.collection('scenarios').onSnapshot((s) => useShop.setState({ scenarios: toMap<import('../model/expansion').Scenario>(s.docs) }), lostConnection);
  // Once the clock has moved to the portal, every device of Cabinet Studio uses it
  db.doc('settings/clock').onSnapshot((d) => { if (d.exists && d.data()?.authority === 'portal') { useShop.setState((x) => ({ clock: { ...x.clock, authority: 'portal' } })); void import('./clockSync').then((c) => c.startPortalClock()); } }, () => {});
  db.doc('settings/owner').onSnapshot((d) => useShop.setState({ owner: d.exists ? (d.data() as Partial<import('../model/ownerTime').OwnerSettings>) : null }), () => {});
  db.doc('settings/baseline').onSnapshot((d) => { const v = d.exists ? d.data() : undefined; try { useShop.setState({ baseline: v && typeof v.json === 'string' ? (JSON.parse(v.json) as import('../model/finance').Baseline) : null }); } catch { useShop.setState({ baseline: null }); } }, () => {});
  db.doc('settings/expenseReview').onSnapshot((d) => { const v = d.exists ? d.data() : undefined; try { useShop.setState({ expenseReview: v && typeof v.json === 'string' ? (JSON.parse(v.json) as import('../model/expenseReview').ExpenseReview) : null }); } catch { useShop.setState({ expenseReview: null }); } }, () => {});
  db.doc('settings/costs').onSnapshot((d) => useShop.setState({ costs: d.exists ? (d.data() as Partial<import('../model/ledger').CostSettings>) : null }), () => {});
  db.doc('settings/capacity').onSnapshot((d) => useShop.setState({ capacity: d.exists ? (d.data() as Partial<import('../model/capacity').Capacity>) : null }), () => {});
  db.doc('timer/active').onSnapshot((d) => {
    const v = d.exists ? (d.data() as Partial<Timer>) : null;
    useShop.setState({ timer: v?.jobId ? (v as Timer) : null });
  }, lostConnection);
  db.doc('inbox/design').onSnapshot((d) => {
    const v = d.exists ? d.data() : undefined;
    // A whole design (project), or just moulding profiles (profiles) to merge into the design that's open
    useShop.setState({ sent: v && typeof v.project === 'string' ? { name: String(v.name ?? 'Design'), at: Number(v.at) || 0, text: v.project, kind: 'project' }
      : v && typeof v.profiles === 'string' ? { name: String(v.name ?? 'Profiles'), at: Number(v.at) || 0, text: v.profiles, kind: 'profiles' } : null });
  }, () => {});
  db.doc('settings/shop').onSnapshot((d) => { if (d.exists) useShop.setState({ rate: Number(d.data()?.rate) || 75 }); }, lostConnection);
  db.doc('settings/height').onSnapshot((d) => { const h = d.exists ? (d.data() as Partial<import('../model/quote').HeightSettings>) : null; setShopHeight(h); useShop.setState({ height: h }); }, () => {});
  db.doc('settings/machine').onSnapshot((d) => useShop.setState({ machine: d.exists ? (d.data() as Partial<import('../model/toolpath').CamSettings>) : null }), () => {});
}

/** Save the prices and hours for work at height, for every job. */
export async function saveHeight(h: Partial<import('../model/quote').HeightSettings>) {
  setShopHeight(h);
  useShop.setState({ height: h });
  if (!db) { saveLocal(); return; }
  try { await db.doc('settings/height').set(h as Record<string, unknown>); }
  catch { useShop.setState({ error: 'Couldn’t save the work-at-height settings. Check the connection and try again.' }); }
}

/** Save the CNC's tools and settings for every job. */
export async function saveMachine(m: Partial<import('../model/toolpath').CamSettings>) {
  useShop.setState({ machine: m });
  if (!db) { saveLocal(); return; }
  try { await db.doc('settings/machine').set(m as Record<string, unknown>); }
  catch { useShop.setState({ error: 'Couldn’t save the machine settings. Check the connection and try again.' }); }
}

/** Clear the inbox once its design is opened. */
export async function clearSent() {
  useShop.setState({ sent: null });
  try { await db?.doc('inbox/design').delete(); } catch { /* it clears next time */ }
}

type Kind = 'jobs' | 'entries' | 'todos' | 'prices' | 'parts' | 'furniture' | 'cabinets' | 'templates' | 'offcuts' | 'purchases' | 'expenses' | 'summaries' | 'plans' | 'runs' | 'orders' | 'scenarios';

/** Change local state at once, then save to the database (or this browser). */
async function write(kind: Kind | 'timer' | 'settings', id: string, data: Record<string, unknown> | null) {
  const s = useShop.getState();
  if (kind === 'timer') useShop.setState({ timer: data && data.jobId ? (data as unknown as Timer) : null });
  else if (kind === 'settings') useShop.setState({ rate: Number(data?.rate) || s.rate });
  else {
    const next = { ...s[kind] } as Record<string, unknown>;
    if (data) next[id] = data; else delete next[id];
    useShop.setState({ [kind]: next } as Partial<ShopState>);
  }
  if (!db) { saveLocal(); return; }
  const path = kind === 'timer' ? 'timer/active' : kind === 'settings' ? 'settings/shop' : `${kind}/${id}`;
  try {
    if (data) await db.doc(path).set(data); else await db.doc(path).delete();
  } catch (e) {
    const code = (e as { code?: string }).code;
    useShop.setState({ error: code === 'quota_exceeded' ? 'The shop clock’s storage is full. Delete finished jobs you no longer need.' : 'Couldn’t save that change to the shop clock. Check your connection and try again.' });
  }
}

export const saveJob = (j: ShopJob) => write('jobs', j.id, j as unknown as Record<string, unknown>);
export async function deleteJob(id: string) {
  const s = useShop.getState();
  if (s.timer?.jobId === id) await write('timer', '', { jobId: null });
  for (const e of Object.values(s.entries).filter((x) => x.jobId === id)) await write('entries', e.id, null);
  for (const t of Object.values(s.todos).filter((x) => x.jobId === id)) await write('todos', t.id, null);
  await write('jobs', id, null);
}

/** The clock is on the portal: changes go there (clockSync.ts). */
const onPortal = () => useShop.getState().clock.authority === 'portal';
const sync = () => import('./clockSync');

/** Use the portal's clock from now on, on every device (after moveClockToPortal has copied everything). */
export async function setClockAuthority(a: 'portal') {
  try { localStorage.setItem('cabinet-studio.clock.authority', a); } catch { /* storage blocked */ }
  if (db) { try { await db.doc('settings/clock').set({ authority: a, at: Date.now() }); } catch { useShop.setState({ error: 'Couldn’t save that the clock moved. Try again.' }); } }
  if (db) await write('timer', '', { jobId: null });
  await (await sync()).startPortalClock();
}

export async function stopTimer(at?: number) {
  if (onPortal()) { await (await sync()).op('stop', at ? { at } : {}); return; }
  const t = useShop.getState().timer;
  if (!t) return;
  const end = Date.now();
  await write('timer', '', { jobId: null });
  // Under 30 seconds is a mis-tap, not work
  if (end - t.start >= 30e3) { const id = uid('time'); await write('entries', id, { id, jobId: t.jobId, phase: t.phase, start: t.start, end }); }
}
export async function startTimer(jobId: string, phase: Phase | string) {
  if (onPortal()) { await (await sync()).op('start', { jobId, activity: phase }); return; }
  if (useShop.getState().timer) await stopTimer();
  await write('timer', '', { jobId, phase, start: Date.now() });
}

export const saveEntry = async (e: Entry, mode: 'refuse' | 'trim' | 'fit' = 'refuse') => (onPortal() ? (await sync()).saveEntryPortal(e, mode) : write('entries', e.id, e as unknown as Record<string, unknown>));
export const deleteEntry = async (id: string) => (onPortal() ? (await sync()).deleteEntryPortal(id) : write('entries', id, null));
export const saveTodo = (t: Todo) => write('todos', t.id, t as unknown as Record<string, unknown>);
export const deleteTodo = (id: string) => write('todos', id, null);
export const newTodo = (jobId: string, text: string, n = 0): Todo => ({ id: uid('todo'), jobId, text, done: false, createdAt: Date.now() + n });
export const setRate = (rate: number) => write('settings', '', { rate });
export const savePrice = (item: PriceItem) => write('prices', item.id, { ...item, updatedAt: Date.now() } as unknown as Record<string, unknown>);
export const deletePrice = (id: string) => write('prices', id, null);
export const savePart = (part: import('../model/customParts').CustomPart) => write('parts', part.id, { ...part, updatedAt: Date.now() } as unknown as Record<string, unknown>);
export const deletePart = (id: string) => write('parts', id, null);
export const saveFurniture = (d: import('../model/furnitureDesign').FurnitureDesign) => write('furniture', d.id, { ...d, updatedAt: Date.now() } as unknown as Record<string, unknown>);
export const deleteFurniture = (id: string) => write('furniture', id, null);
export const saveCabinet = (c: SavedCabinet) => write('cabinets', c.id, { ...c, updatedAt: Date.now() } as unknown as Record<string, unknown>);
export const deleteCabinet = (id: string) => write('cabinets', id, null);
/** A drawing template saved (one default at a time). */
export async function saveTemplate(t: import('../drawings/templates').DrawingTemplate) {
  if (t.isDefault) for (const o of Object.values(useShop.getState().templates)) if (o.id !== t.id && o.isDefault) await write('templates', o.id, { ...o, isDefault: false } as unknown as Record<string, unknown>);
  await write('templates', t.id, { ...t, updatedAt: Date.now() } as unknown as Record<string, unknown>);
}
export const deleteTemplate = (id: string) => write('templates', id, null);
export const saveOffcut = (o: StockOffcut) => write('offcuts', o.id, o as unknown as Record<string, unknown>);
export const deleteOffcut = (id: string) => write('offcuts', id, null);
export const dismissError = () => useShop.setState({ error: null });

export const hours = (ms: number) => ms / 36e5;

/**
 * The clock's task an activity counts under, against the quote's estimate (which is by the clock's
 * original tasks): engineering is design, face frames are casework, delivery is install, the shop's
 * own activities are admin. The detail by activity is in the owner's time reports.
 */
export function estimatePhaseOf(id: string): Phase {
  const m: Record<string, Phase> = { Consultation: 'Consult & estimate', Estimating: 'Consult & estimate', Engineering: 'Design & layout', 'CNC programming': 'Design & layout', 'Material handling': 'Material run', 'CNC loading': 'CNC run (attended)', 'Face frames': 'Casework', Delivery: 'Install', Marketing: 'Admin', 'Software development': 'Admin', 'Shop maintenance': 'Admin', 'Equipment maintenance': 'Admin' };
  return m[id] ?? ((PHASES as readonly string[]).includes(id) ? (id as Phase) : 'Other');
}

/** Hours logged on a job, by task, counting a running clock. */
export function jobHours(jobId: string, s = useShop.getState(), now = Date.now()) {
  const byPhase: Partial<Record<Phase, number>> = {};
  let total = 0;
  const add = (p: Phase | string, ms: number) => { const k = estimatePhaseOf(p); byPhase[k] = (byPhase[k] ?? 0) + hours(ms); total += hours(ms); };
  for (const e of Object.values(s.entries)) if (e.jobId === jobId) add(e.phase, e.end - e.start);
  if (s.timer?.jobId === jobId) add(s.timer.phase, now - s.timer.start);
  return { total, byPhase };
}

/** Offer a file to save: through claude.ai where the page runs there, else the browser's own download. Resolves whether it was offered. */
export async function downloadText(filename: string, data: string, type = 'application/json'): Promise<boolean> {
  if (downloads) { try { await downloads.save({ filename, data }); return true; } catch { return false; } }
  try {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30e3);
    return true;
  } catch { return false; }
}

/** The time log as a spreadsheet's text (activity names as the clock shows them, and each entry's id). */
export function timeLogCsv(s = useShop.getState(), label: (id: string) => string = (x) => x): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const lines = ['Date,Job,Client,Activity,Start,End,Hours,Note,Entry id,Job id,Start (ms),End (ms)'];
  for (const e of Object.values(s.entries).sort((a, b) => a.start - b.start)) {
    const j = s.jobs[e.jobId];
    lines.push([day(e.start), q(j?.name ?? (e.jobId === 'shop' ? 'Shop and business' : '')), q(j?.client), q(label(String(e.phase))), new Date(e.start).toISOString(), new Date(e.end).toISOString(), hours(e.end - e.start).toFixed(2), q(e.note), q(e.id), q(e.jobId), e.start, e.end].join(','));
  }
  return lines.join('\n');
}

/** The time log as a spreadsheet, offered as a download where the page can. */
export async function exportCsv() {
  if (!downloads) return;
  const s = useShop.getState();
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const hm = (t: number) => new Date(t).toTimeString().slice(0, 5);
  const lines = ['Date,Job,Client,Task,Start,End,Hours,Note'];
  for (const e of Object.values(s.entries).sort((a, b) => a.start - b.start)) {
    const j = s.jobs[e.jobId];
    lines.push([day(e.start), q(j?.name), q(j?.client), q(e.phase), hm(e.start), hm(e.end), hours(e.end - e.start).toFixed(2), q(e.note)].join(','));
  }
  try { await downloads.save({ filename: `shop-time-log-${day(Date.now())}.csv`, data: lines.join('\n') }); } catch { /* viewer declined */ }
}

/** When a job's payments are expected (Money tab), shared by every device: by payment key, YYYY-MM-DD; blank clears it. */
export async function saveExpected(folderId: string, key: string, date: string) {
  const cur = { ...(useShop.getState().expected[folderId] ?? {}) };
  if (date) cur[key] = date; else delete cur[key];
  useShop.setState((s) => ({ expected: { ...s.expected, [folderId]: cur } }));
  if (!db) { saveLocal(); return; }
  const id = folderId.replace(/[^A-Za-z0-9_-]/g, '_');
  try { await db.doc(`expected/${id}`).set({ folderId, dates: cur }); }
  catch { useShop.setState({ error: 'Couldn’t save the expected date. Check the connection and try again.' }); }
}

/* ---------- Backup and restore of the shared shop data ---------- */

/** The collections a backup holds: everything the shop shares except the timer and the inbox, which are of the moment. */
const BACKUP_KINDS: Kind[] = ['jobs', 'entries', 'todos', 'prices', 'parts', 'furniture', 'cabinets', 'templates', 'offcuts', 'purchases', 'expenses', 'summaries', 'plans', 'runs', 'orders', 'scenarios'];
export interface ShopBackup { kind: 'cabinet-studio-shop-backup'; version: 1 | 2 | 3 | 4; at: number; data: Partial<Record<Kind, Record<string, unknown>>>; rate: number; machine: unknown; height: unknown; expected: Record<string, Record<string, string>>; /** Version 2 on. */ costs?: unknown; capacity?: unknown; /** Version 3 on. */ owner?: unknown; baseline?: unknown; /** Version 4: the portal clock's own records (settings, arrivals and departures). */ clock?: { settings?: unknown; presence?: unknown[] } }

/** Everything the shop shares, as one JSON document. */
export function shopBackup(s = useShop.getState(), at = Date.now(), clock?: ShopBackup['clock']): ShopBackup {
  return { kind: 'cabinet-studio-shop-backup', version: 4, ...(clock ? { clock } : {}), at, data: Object.fromEntries(BACKUP_KINDS.map((k) => [k, s[k]])), rate: s.rate, machine: s.machine, height: s.height, expected: s.expected, costs: s.costs, capacity: s.capacity, owner: s.owner, baseline: s.baseline };
}

/** What a backup would change: per collection, entries added and replaced. Nothing is deleted by a restore. */
export function restorePlan(b: ShopBackup, s = useShop.getState()): { kind: Kind; add: number; replace: number }[] {
  return BACKUP_KINDS.map((k) => {
    const theirs = (b.data[k] ?? {}) as Record<string, unknown>;
    const ours = s[k] as Record<string, unknown>;
    const ids = Object.keys(theirs);
    return { kind: k, add: ids.filter((id) => !(id in ours)).length, replace: ids.filter((id) => id in ours && JSON.stringify(ours[id]) !== JSON.stringify(theirs[id])).length };
  }).filter((x) => x.add || x.replace);
}

export function readBackup(text: string): ShopBackup {
  const b = JSON.parse(text) as ShopBackup;
  if (b?.kind !== 'cabinet-studio-shop-backup' || typeof b.data !== 'object') throw new Error('That isn’t a Cabinet Studio shop backup.');
  return b;
}

/** Download the backup. */
export async function exportShopBackup(): Promise<boolean> {
  if (!downloads) return false;
  const day = new Date().toISOString().slice(0, 10);
  // On the portal's clock: everything it holds comes into the backup first
  let clock: ShopBackup['clock'];
  if (onPortal()) { const c = await sync(); await c.refreshEntries(5000); const P = await import('../portal'); const ex = await P.clockExport(); clock = { settings: ex.settings, presence: ex.presence }; }
  await downloads.save({ filename: `Cabinet Studio shop backup ${day}.json`, data: JSON.stringify(shopBackup(useShop.getState(), Date.now(), clock), null, 1) });
  return true;
}

/** Put a backup's entries back: adds what's missing and replaces what differs; anything added since stays. */
export async function restoreShopBackup(b: ShopBackup): Promise<number> {
  let n = 0;
  const s = useShop.getState();
  for (const k of BACKUP_KINDS) {
    const changed = Object.entries((b.data[k] ?? {}) as Record<string, Record<string, unknown>>).filter(([id, v]) => JSON.stringify((s[k] as Record<string, unknown>)[id]) !== JSON.stringify(v));
    // On the portal's clock, labor and CNC runs go back there (by id, as they were)
    if (onPortal() && (k === 'entries' || k === 'runs')) { if (changed.length) { const P = await import('../portal'); await P.clockImport(k === 'entries' ? changed.map(([, v]) => v) : [], k === 'runs' ? changed.map(([, v]) => v) : []); n += changed.length; } continue; }
    for (const [id, v] of changed) { await write(k, id, v); n++; }
  }
  if (b.clock?.settings && onPortal()) { const P = await import('../portal'); await P.clockSettings(b.clock.settings as never).catch(() => undefined); }
  if (onPortal()) await (await sync()).refreshEntries(800);
  if (b.machine) await saveMachine(b.machine as Partial<import('../model/toolpath').CamSettings>);
  if (b.height) await saveHeight(b.height as Partial<import('../model/quote').HeightSettings>);
  if (b.rate && b.rate !== s.rate) await setRate(b.rate);
  if (b.costs) await saveCosts(b.costs as Partial<import('../model/ledger').CostSettings>);
  if (b.capacity) await saveCapacity(b.capacity as Partial<import('../model/capacity').Capacity>);
  if (b.owner) await saveOwner(b.owner as Partial<import('../model/ownerTime').OwnerSettings>);
  // A baseline is replaced only by a newer one
  const bl = b.baseline as import('../model/finance').Baseline | undefined;
  if (bl?.months && (!s.baseline || bl.importedAt > s.baseline.importedAt)) await saveBaseline(bl);
  for (const [folderId, dates] of Object.entries(b.expected ?? {})) for (const [key, date] of Object.entries(dates)) if (s.expected[folderId]?.[key] !== date) await saveExpected(folderId, key, date);
  return n;
}

/* ---------- Purchases, expenses, summaries, plans, and the costs and capacity settings ---------- */

export const savePurchase = (x: import('../model/procurement').Purchase) => write('purchases', x.id, { ...x, updatedAt: Date.now() } as unknown as Record<string, unknown>);
export const deletePurchase = (id: string) => write('purchases', id, null);
export const saveExpense = (x: import('../model/ledger').Expense) => write('expenses', x.id, x as unknown as Record<string, unknown>);
export const deleteExpense = (id: string) => write('expenses', id, null);
/** A summary is keyed by the job; ids in the store can't hold every character a key can, so they're made safe. */
export const summaryId = (jobKey: string) => jobKey.replace(/[^A-Za-z0-9_-]/g, '_');
export const saveSummary = (x: import('../model/dashboard').ProjectSummary) => write('summaries', summaryId(x.jobKey), x as unknown as Record<string, unknown>);
export const savePlan = (x: import('../model/capacity').JobPlan) => write('plans', summaryId(x.jobKey), x as unknown as Record<string, unknown>);

async function saveSetting(path: 'settings/costs' | 'settings/capacity' | 'settings/owner', key: 'costs' | 'capacity' | 'owner', v: Record<string, unknown>) {
  useShop.setState({ [key]: v } as Partial<ShopState>);
  if (!db) { saveLocal(); return; }
  try { await db.doc(path).set(v); } catch { useShop.setState({ error: 'Couldn’t save that setting. Check the connection and try again.' }); }
}
export const saveCosts = (c: Partial<import('../model/ledger').CostSettings>) => saveSetting('settings/costs', 'costs', c as Record<string, unknown>);
export const saveCapacity = (c: Partial<import('../model/capacity').Capacity>) => saveSetting('settings/capacity', 'capacity', c as Record<string, unknown>);
export const saveOwner = (o: Partial<import('../model/ownerTime').OwnerSettings>) => saveSetting('settings/owner', 'owner', o as Record<string, unknown>);

/* ---------- The CNC's run time, manufacturing orders, expansion scenarios, the financial baseline ---------- */

export const saveRun = async (x: import('../model/ownerTime').MachineRun) => (onPortal() ? (await sync()).saveRunPortal(x) : write('runs', x.id, x as unknown as Record<string, unknown>));
export const deleteRun = async (id: string) => (onPortal() ? (await sync()).deleteRunPortal(id) : write('runs', id, null));
export const saveOrder = (x: import('../model/production').ProductionOrder) => write('orders', x.id, { ...x, updatedAt: Date.now() } as unknown as Record<string, unknown>);
export const deleteOrder = (id: string) => write('orders', id, null);
export const saveScenario = (x: import('../model/expansion').Scenario) => write('scenarios', x.id, x as unknown as Record<string, unknown>);
export const deleteScenario = (id: string) => write('scenarios', id, null);
/** The baseline is one document (kept as JSON text: its months are many nested numbers). */
/** The expense review (decisions only ever kept here: nothing goes back to QuickBooks). */
export async function saveExpenseReview(r: import('../model/expenseReview').ExpenseReview | null) {
  useShop.setState({ expenseReview: r });
  if (!db) { saveLocal(); return; }
  try { if (r) await db.doc('settings/expenseReview').set({ json: JSON.stringify(r), at: Date.now() }); else await db.doc('settings/expenseReview').delete(); }
  catch { useShop.setState({ error: 'Couldn’t save the expense review. Check the connection and try again.' }); }
}
export async function saveBaseline(b: import('../model/finance').Baseline | null) {
  useShop.setState({ baseline: b });
  if (!db) { saveLocal(); return; }
  try { if (b) await db.doc('settings/baseline').set({ json: JSON.stringify(b), importedAt: b.importedAt }); else await db.doc('settings/baseline').delete(); }
  catch { useShop.setState({ error: 'Couldn’t save the financial baseline. Check the connection and try again.' }); }
}
