// Cabinet Studio's reach into the client portal (the Cloudflare Worker in portal/), through the
// claude.ai connector Cody adds as "CJC Portal". Every call runs from a button he pressed.
import { capability, type Mcp } from './runtime';

export const PORTAL = 'CJC Portal';

export class PortalError extends Error { constructor(message: string, public code?: string) { super(message); } }

export interface ShopDoc { id: string; title: string; kind: 'license' | 'insurance' | 'terms' | 'other'; mimeType: string; size: number; expires?: string; uploadedAt: number }
export interface Shop { company: string[]; about: string; terms: string; docs: ShopDoc[]; contactEmail?: string }
export interface JobStatus {
  job_id: string; project: string; url: string; version: number; publishedAt: number;
  views: number; lastViewed: number | null;
  signed: { name: string; at: number; version: number; current: boolean; /** Options ticked, and the total and deposit signed for. */ options?: string[]; total?: number; deposit?: number; payBy?: 'card' | 'check' } | null;
  cancelDeadline: string | null;
  cancelled: { at: number } | null;
  /** Where the portal saved the signed agreement in Dropbox when they signed, or why it couldn't. */
  signed_saved?: { at: number; version: number; path?: string; error?: string } | null;
  invoices?: Invoice[];
  /** Drawing sets the client approved: the set's version, the design fingerprint sent with it, the alternative, who and when. */
  drawing_approvals?: { version: number; fingerprint?: string; altName?: string; name: string; at: number }[];
  /** Decisions the client has made on their page (picked an option), for the shop to bring in. */
  decisions_made?: { id: string; optionId: string; label?: string; priceDelta?: number; name: string; at: number; state?: ChoiceState; awaitingChangeOrder?: boolean; changeOrder?: { id: string; number?: number }; inForce?: { optionId: string; label: string; priceDelta: number; state: ChoiceState } }[];
  /** Choices and change orders side by side, with anything that doesn't add up. */
  selections_reconciliation?: { selections: { id: string; title: string; delta: number; changeOrder?: { number: number; state: string }; problem?: string }[]; changeOrders: { number: number; amount: number; choices: number; problem?: string }[] };
  /** Choices the client made that the proposal on their page doesn't include: they can't sign until it does. */
  proposal_needs_update?: { id: string; title: string; optionId: string; label: string; priceDelta: number }[];
  /** What the client still has to do, as their page lists it. */
  outstanding?: string[];
  /** The design the signed version was made from. */
  signed_design?: { fingerprint?: string; altId?: string; altName?: string } | null;
  invoiceError?: string | null;
  drawings?: { publishedAt: number; version: number; title: string } | null;
  model?: { publishedAt: number; version: number } | null;
  comments?: PortalComment[];
  unread?: number;
  change_orders?: ChangeOrderStatus[];
  /** The signed total plus approved change orders. */
  adjusted_total?: number | null;
  /** A signed agreement replaced by the version now on the page, which can be put back. */
  replaced_signed?: { version: number; name: string; at: number } | null;
  /** The design went up as a draft before signing (a returning client). */
  design_shared?: { at: number } | null;
}
export interface ChangeOrderStatus {
  id: string; number: number; title: string; lines: { label: string; amount: number }[]; amount: number;
  days: number | null; hours?: number | null; note: string | null; billing: 'now' | 'final'; publishedAt: number; url: string;
  approved: { name: string; at: number } | null; declined: { at: number; reason?: string } | null; voided: number | null; invoiceId: string | null;
}
export interface NewChangeOrder { title: string; lines: { label: string; amount: number }[]; days?: number; hours?: number; note?: string; billing: 'now' | 'final'; /** The client's choices it settles. */ selections?: { id: string; option_id: string }[] }
/** Where a client's choice stands on the portal (portal/src/showroom.ts). */
export type ChoiceState = 'pending-proposal' | 'in-agreement' | 'confirmed' | 'awaiting-change-order' | 'in-change-order';
export interface PortalComment { id: string; at: number; from: 'client' | 'shop'; name: string; text: string; about: string; read?: boolean; mark?: { sheet: number; x: number; y: number; w: number; h: number }; picks?: import('./model/clientChoices').ClientPicks }
export interface Invoice {
  id: string; kind: 'deposit' | 'final' | 'change'; number: string | null; amount: number; balance: number; paid: boolean;
  emailed: boolean; payLink: boolean; createdAt: number;
  payments: { method: 'check' | 'cash' | 'other'; amount: number; ref?: string; at: number }[];
}
export interface QbStatus {
  configured: boolean; connected: boolean; company: string | null; sandbox: boolean; connectPage: string; redirectUri: string;
  settings: { itemId?: string; itemName?: string; autoDeposit: boolean; email: boolean }; expiresAt: number | null;
}
export interface Proposal {
  job_id: string; project: string;
  client: { first?: string; last?: string; email?: string; phone?: string; address?: string };
  agreement_html: string; total: number; deposit: number;
  /** The plain-language page: the work by area, materials, the price in sections, and options to tick. */
  summary?: { areas: { title: string; items: string[] }[]; materials: { label: string; value: string }[] };
  sections?: { label: string; price: number }[];
  options?: { id: string; label: string; price: number; items: string[] }[];
  renderings?: { name: string; mimeType: string; data: string }[];
  keep_renderings?: boolean; replace_signed?: boolean;
  /** The client's Dropbox folder: the portal saves the signed agreement there when they sign. */
  dropbox_folder?: { id: string; path: string };
  /** The design this proposal prices (kept with the signature). */
  design?: { fingerprint?: string; alt_id?: string; alt_name?: string };
  /** The client's choices this proposal's price includes (decision id to option id). */
  selections_included?: Record<string, string>;
}

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call<T = Raw>(tool: string, input: Raw = {}): Promise<T> {
  const mcp = await capability<Mcp>('mcp');
  if (!mcp) throw new PortalError('The client portal works when Cabinet Studio is open on claude.ai with the CJC Portal connector added.', 'unavailable');
  try {
    const res = await mcp.callTool(PORTAL, tool, input, { cache: false });
    const payload = res.payload ?? res.content.find((c) => c.text)?.text;
    return (typeof payload === 'string' ? JSON.parse(payload) : payload) as T;
  } catch (e) {
    const err = e as { code?: string; message?: string; result?: { content?: { text?: string }[] } };
    if (err instanceof PortalError) throw err;
    const text = err.result?.content?.find((c) => c.text)?.text || err.message || '';
    throw new PortalError(friendly(err.code, text), err.code);
  }
}

function friendly(code: string | undefined, text: string): string {
  switch (code) {
    case 'server_not_connected': case 'server_not_found': return 'The CJC Portal connector isn’t added. Follow the portal setup steps, then add it in claude.ai Settings → Connectors.';
    case 'needs_reauth': return 'Reconnect CJC Portal in claude.ai Settings → Connectors.';
    case 'not_in_manifest': case 'approval_required': case 'not_granted': return 'CJC Portal isn’t allowed for this page yet. Try again and choose Allow when claude.ai asks.';
    case 'server_unavailable': return 'The portal didn’t answer. Check the Worker is deployed in Cloudflare, then try again.';
    case 'tool_error': return text.slice(0, 300);
    default: return text ? `Portal: ${text.slice(0, 300)}` : 'Something went wrong reaching the portal.';
  }
}

export const getShop = async () => (await call<{ shop: Shop }>('get_shop')).shop;
export const updateShop = async (patch: Partial<Omit<Shop, 'docs'>>) => (await call<{ shop: Shop }>('update_shop', patch)).shop;
export const uploadShopDoc = async (doc: { id?: string; title: string; kind: ShopDoc['kind']; mimeType?: string; expires?: string; data?: string; source_url?: string }) =>
  (await call<{ doc: ShopDoc }>('upload_shop_doc', doc)).doc;
export const deleteShopDoc = (id: string) => call('delete_shop_doc', { id });
export const publishProposal = (p: Proposal) => call<JobStatus>('publish_proposal', p as unknown as Raw);
export const jobStatus = (jobId: string) => call<JobStatus>('job_status', { job_id: jobId });
export const listJobs = async () => (await call<{ jobs: JobStatus[] }>('list_jobs')).jobs;
/**
 * The drawing set on the client's page. Each call to the portal is limited in size, so a big set (the
 * printable document plus each sheet for marking up) goes as its JSON in pieces, the last putting it together.
 */
export async function publishDrawings(jobId: string, html: string, title: string, css: string, sheets: { number: string; title: string; svg: string }[], onProgress?: (done: number, of: number) => void, design?: { fingerprint?: string; alt_id?: string; alt_name?: string }): Promise<JobStatus> {
  const whole = { job_id: jobId, html, title, css, sheets, ...(design ?? {}) };
  const text = JSON.stringify({ html, title, css, sheets, ...(design ?? {}) });
  if (text.length <= PIECE_B64) return call<JobStatus>('publish_drawings', whole as unknown as Raw);
  const id = Math.random().toString(36).slice(2, 12);
  const n = Math.ceil(text.length / PIECE_B64);
  let last: unknown = null;
  for (let i = 0; i < n; i++) {
    onProgress?.(i, n);
    last = await call('publish_drawings', { job_id: jobId, html: `<!--CJC-PART ${i}/${n} ${id}-->${text.slice(i * PIECE_B64, (i + 1) * PIECE_B64)}` });
  }
  return last as JobStatus;
}
export const replyComment = (jobId: string, text: string, about = 'proposal') => call<JobStatus>('reply_comment', { job_id: jobId, text, about });
export const markCommentsRead = (jobId: string) => call<JobStatus>('mark_comments_read', { job_id: jobId });
export type ApptKind = 'measure' | 'design' | 'review' | 'install' | 'delivery' | 'other';
export const apptKinds: { v: ApptKind; label: string }[] = [
  { v: 'measure', label: 'Measure' }, { v: 'design', label: 'Design meeting' }, { v: 'review', label: 'Review & sign' },
  { v: 'install', label: 'Install' }, { v: 'delivery', label: 'Delivery' }, { v: 'other', label: 'Other' },
];
export interface Appointment {
  id: string; jobId?: string; who: string; kind: ApptKind; start: string; minutes: number;
  location?: string; phone?: string; notes?: string; clientNote?: string; remind: number[]; share: boolean;
  /** The client's Dropbox folder, to open them from the schedule. */
  folder?: { id: string; stage: string };
  updatedAt: number;
}
export const listAppointments = async (from?: string) => (await call<{ appointments: Appointment[] }>('list_appointments', from ? { from } : {})).appointments;
export const saveAppointment = async (a: Partial<Appointment> & { start: string }) => {
  const { jobId, clientNote, ...rest } = a;
  return (await call<{ appointment: Appointment }>('save_appointment', { ...rest, ...(jobId !== undefined ? { job_id: jobId } : {}), ...(clientNote !== undefined ? { client_note: clientNote } : {}) })).appointment;
};
export const deleteAppointment = (id: string) => call('delete_appointment', { id });
export const calendarFeed = () => call<{ url: string; webcal: string }>('calendar_feed');

export interface DbxStatus { configured: boolean; connected: boolean; name: string | null; email: string | null; connectPage: string; redirectUri: string }
export const dropboxStatus = () => call<DbxStatus>('dropbox_status');
/** One photo into a Dropbox folder, through the portal (Cabinet Studio's own Dropbox connector can't write pictures). */
/**
 * A file's base64 into a Dropbox folder: in one call when it's small, otherwise in pieces (each
 * call from the page is limited to 1 MB). Pieces are a multiple of 4 characters, so each decodes alone.
 */
const PIECE_B64 = 600_000;
export async function savePhoto(folder: string, name: string, data: string): Promise<{ path: string; size: number }> {
  if (data.length <= PIECE_B64) return call<{ path: string; size: number }>('save_photo', { folder, name, data });
  let session: string | undefined, offset = 0;
  for (let i = 0; i < data.length; i += PIECE_B64) {
    const last = i + PIECE_B64 >= data.length;
    const r = await saveVideoChunk({ session, offset, data: data.slice(i, i + PIECE_B64), ...(last ? { folder, name } : {}) });
    session = r.session || session; offset = r.offset;
    if (last) return { path: r.path ?? `${folder}/${name}`, size: r.size ?? offset };
  }
  throw new PortalError('Nothing to save.', 'empty');
}
/** The 3D model (.glb, base64) onto a signed job's page, in pieces under the 1 MB call limit. */
export async function publishModel(jobId: string, b64: string, onProgress?: (done: number, of: number) => void): Promise<JobStatus> {
  const parts = Math.max(1, Math.ceil(b64.length / PIECE_B64));
  let last: unknown = null;
  for (let i = 0; i < parts; i++) {
    last = await call('publish_model', { job_id: jobId, part: i, parts, data: b64.slice(i * PIECE_B64, (i + 1) * PIECE_B64) });
    onProgress?.(i + 1, parts);
  }
  return last as JobStatus;
}
/** One piece of a video: start (no session), add, or finish (with the folder and name). */
export const saveVideoChunk = (a: { session?: string; offset: number; data: string; folder?: string; name?: string }) => call<{ session: string; offset: number; path?: string; size?: number }>('save_video_chunk', a);

export const qbStatus = () => call<QbStatus>('qb_status');
export const qbItems = async () => (await call<{ items: { id: string; name: string }[] }>('qb_items')).items;
export const qbSettings = (patch: { item_id?: string; item_name?: string; auto_deposit?: boolean; email?: boolean }) => call('qb_settings', patch);
export const createInvoice = (jobId: string, kind: Invoice['kind'], amount?: number, description?: string) =>
  call<JobStatus>('create_invoice', { job_id: jobId, kind, ...(amount !== undefined ? { amount } : {}), ...(description ? { description } : {}) });
export const restoreSigned = (jobId: string) => call<JobStatus>('restore_signed', { job_id: jobId });
/** Save the signed agreement (and approved change orders) into the client's Dropbox folder. */
/** A job's text file saved over itself in Dropbox (so Dropbox keeps its history); with rev, only if it's still that revision (else a CONFLICT error). */
export const saveTextFile = (path: string, content: string, rev?: string) => call<{ path: string; rev: string; server_modified: string; size: number }>('save_text_file', { path, content, ...(rev ? { rev } : {}) });
/** A job text file's saved versions in Dropbox, newest first. */
export const fileRevisions = (path: string, limit = 25) => call<{ revisions: { rev: string; server_modified: string; size: number }[] }>('file_revisions', { path, limit });
/** One saved version of a job text file. */
export const readFileRevision = (path: string, rev: string) => call<{ rev: string; content: string }>('read_file_revision', { path, rev });
export const saveSignedAgreement = (jobId: string, folder?: string) => call<{ saved?: string; change_orders?: string[] }>('save_signed_agreement', { job_id: jobId, ...(folder ? { folder } : {}) });
export const publishChangeOrder = (jobId: string, c: NewChangeOrder) => call<JobStatus & { change_order_url: string }>('publish_change_order', { job_id: jobId, ...c });
export const voidChangeOrder = (jobId: string, id: string) => call<JobStatus>('void_change_order', { job_id: jobId, id });
export const billChangeOrder = (jobId: string, id: string) => call<JobStatus>('create_invoice', { job_id: jobId, kind: 'change', change_order_id: id });
export const recordPayment = (jobId: string, invoiceId: string, method: 'check' | 'cash' | 'other', amount: number, ref?: string) =>
  call<JobStatus>('record_payment', { job_id: jobId, invoice_id: invoiceId, method, amount, ...(ref ? { ref } : {}) });

/** Documents that expire within `days` (or already have), soonest first. */
export function expiring(docs: ShopDoc[], days = 45, now = Date.now()): (ShopDoc & { daysLeft: number })[] {
  return docs
    .filter((d) => d.expires)
    .map((d) => ({ ...d, daysLeft: Math.ceil((Date.parse(`${d.expires}T23:59:59`) - now) / 864e5) }))
    .filter((d) => d.daysLeft <= days)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export const blobToBase64 = (b: Blob) => new Promise<string>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => fail(r.error);
  r.readAsDataURL(b);
});

/* ---------- The Shop Clock on the portal (portal/src/clockCore.ts): the one timer every device shares ---------- */

import type { Activity, ClockJob, Entry as ClockEntry, MachineRun as ClockRun, Presence, Settings as ClockSettings, Timer as ClockTimer } from '../portal/src/clockCore';
export type { Activity, ClockJob, ClockEntry, ClockRun, Presence, ClockSettings, ClockTimer };
export interface ClockState {
  rev: number; now: number; timer: ClockTimer | null; last: { jobId: string; activity: string } | null; machine: { jobId?: string; since: number; attended: boolean } | null;
  jobs: ClockJob[]; activities: Activity[]; favorites: string[];
  settings: Pick<ClockSettings, 'auto' | 'maxHours' | 'dayEnd' | 'tz' | 'lockScreen' | 'remindAt' | 'places' | 'periods'>;
  today: ClockEntry[]; alerts: { kind: string; text: string; since: number }[];
}
export type ClockOpName = 'start' | 'switchActivity' | 'switchJob' | 'pause' | 'break' | 'resume' | 'resumeLast' | 'stop';
const opId = () => `cs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export const clockState = () => call<ClockState>('clock_state');
export const clockOp = (op: ClockOpName, a: { jobId?: string; activity?: string; at?: number; opId?: string } = {}) =>
  call<{ ok: boolean; state: ClockState }>('clock_op', { op, op_id: a.opId ?? opId(), ...(a.jobId ? { job_id: a.jobId } : {}), ...(a.activity ? { activity: a.activity } : {}), ...(a.at ? { at: a.at } : {}) });
export const clockEntries = (from: number, to: number) => call<{ entries: ClockEntry[]; runs: ClockRun[]; presence: Presence[] }>('clock_entries', { from, to });
export const clockSaveEntry = (e: { id?: string; jobId: string; phase: string; start: number; end: number; note?: string; status?: ClockEntry['status'] }, mode: 'refuse' | 'trim' | 'fit' = 'refuse') =>
  call<{ ok: boolean; entry: ClockEntry }>('clock_save_entry', { op_id: opId(), mode, entry: e });
export const clockDeleteEntry = (id: string) => call('clock_delete_entry', { op_id: opId(), id });
export const clockAssign = (ids: string[], patch: { jobId?: string; activity?: string; status?: ClockEntry['status'] }) =>
  call<{ changed: number }>('clock_assign', { op_id: opId(), ids, ...(patch.jobId ? { job_id: patch.jobId } : {}), ...(patch.activity ? { activity: patch.activity } : {}), ...(patch.status ? { status: patch.status } : {}) });
export const clockProvisional = (key: string, list: { jobId: string; phase: string; start: number; end: number; note?: string }[]) =>
  call<{ added: number }>('clock_provisional', { op_id: key, list, device: 'Cabinet Studio' });
export const clockMachine = (op: 'start' | 'stop' | 'add' | 'delete', a: { jobId?: string; attended?: boolean; at?: number; start?: number; end?: number; id?: string } = {}) =>
  call('clock_machine', { op_id: opId(), op, ...(a.jobId ? { job_id: a.jobId } : {}), ...(a.attended != null ? { attended: a.attended } : {}), ...(a.at ? { at: a.at } : {}), ...(a.start ? { start: a.start, end: a.end } : {}), ...(a.id ? { id: a.id } : {}) });
export const clockSyncJobs = (jobs: { id: string; name: string; client?: string; status: 'active' | 'done' }[]) => call<{ changed: number }>('clock_sync_jobs', { jobs });
export const clockSettings = async (patch?: Partial<ClockSettings>) => (await call<{ settings: ClockSettings }>('clock_settings', patch ? { patch } : {})).settings;
export const clockImport = (entries: unknown[], runs: unknown[] = []) => call<{ added: number; replaced: number }>('clock_import', { entries, runs });
export const clockExport = () => call<{ entries: ClockEntry[]; runs: ClockRun[]; presence: Presence[]; settings: ClockSettings }>('clock_export');
export const clockDevices = (a: { pair?: boolean; label?: string; revoke?: string } = {}) =>
  call<{ devices: { id: string; label: string; kind: string; createdAt: number; lastSeen?: number }[]; kiosk: string; live_activity_push: boolean; pairing?: { code: string; expires: number }; revoked?: number }>('clock_devices', a);

/* ---------- The client's page as a showroom: choices to make, the timeline, care and warranty, the designs priced ---------- */

export interface PortalSelection { id: string; title: string; required: boolean; deadline?: string; affects?: string[]; options: { id: string; label: string; price_delta: number; note?: string }[] }
export const publishSelections = (jobId: string, selections: PortalSelection[]) => call<JobStatus>('publish_selections', { job_id: jobId, selections });
export const updateProjectInfo = (jobId: string, info: { milestones?: { label: string; date?: string; done?: boolean }[]; care?: string; care_for?: string; warranty?: string; alternatives?: { id: string; name: string; total: number; highlights: string[]; current?: boolean }[] }) =>
  call<JobStatus>('update_project_info', { job_id: jobId, ...info });
