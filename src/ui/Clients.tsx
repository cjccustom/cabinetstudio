import { useEffect, useState } from 'react';
import { ConsultationReview } from './Consultation';
import { LeadSection } from './Business';
import { askConfirm } from './Confirm';
import { create } from 'zustand';
import { useStore, normalize } from '../store';
import type { Project } from '../model/types';
import { uid, sampleProject } from '../model/defaults';
import { clientInfoDoc, clientName, clientOf, emptyClient, folderName, JOBS_ROOT, ordersDoc, parseFolderName, quoteDoc, stageById, stageByFolder, stages, type ClientInfo, type Measurement, type StageId } from '../model/client';
import { releaseOf } from '../model/release';
import { asciiHtml, filesByClient, createClientFolder, fileRev, listClients, listFolder, moveFolder, readFile, whereIs, writeFile, DropboxError, type DbxEntry } from '../dropbox';
import { saveJobFiles, SaveConflict, type JobFile } from '../jobFiles';
import { fromNewerApp, SCHEMA_VERSION } from '../model/schema';
import { JobBusiness } from './JobBusiness';
import { logActivity, summarize } from '../model/dashboard';
import { saveSummary } from '../shop/shop';
import { fileRevisions, readFileRevision, saveTextFile, type PortalError } from '../portal';
import { Field, Section } from './fields';
import { ClientPortal } from './Portal';
import { ContractSection } from './Contract';
import { ClientAppointments, ComingUp } from './Schedule';
import { ClientPhotos } from './Photos';
import { listJobs, type JobStatus } from '../portal';
import { quoteStates, sentText, FOLLOW_UP_DAYS, MARK_PREFIX } from '../model/quoteQueue';

const DESIGN_FILE = 'Cabinet Studio design.json';
const INFO_FILE = 'Client info.md';
const QUOTE_FILE = 'Quote and purchase agreement.html';
const ORDERS_FILE = 'Orders.md';

/** A short signature of the design (its Dropbox link aside), to tell when it has changed since the last save. */
export const sig = (p: Project) => {
  const t = JSON.stringify({ ...p, dropbox: undefined });
  let h = 0x811c9dc5, k = 0x9e3779b9;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); h = Math.imul(h ^ c, 0x01000193) >>> 0; k = Math.imul(k ^ c, 0x85ebca6b) >>> 0; }
  return `${t.length}:${h.toString(36)}${k.toString(36)}`;
};
const SAVED_SIG = 'cabinet-studio.savedSig.v1';
/** The signature as last saved or opened survives a reload, so a reopened page doesn't call a saved design unsaved. */
const keptSig = () => { try { return localStorage.getItem(SAVED_SIG) ?? ''; } catch { return ''; } };

/** What Dropbox has, shared by the list and the sheet. */
export const useDbx = create<{
  folders: Record<StageId, DbxEntry[]> | null;
  busy: string;
  error: string;
  note: string;
  /** The project as last saved to (or opened from) Dropbox, to tell when there are unsaved changes. */
  savedSig: string;
  set: (p: Partial<{ folders: Record<StageId, DbxEntry[]> | null; busy: string; error: string; note: string; savedSig: string }>) => void;
}>((set) => ({ folders: null, busy: '', error: '', note: '', savedSig: keptSig(), set: (p) => { if (p.savedSig != null) { try { localStorage.setItem(SAVED_SIG, p.savedSig); } catch { /* storage blocked */ } } set(p); } }));


async function run<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
  const s = useDbx.getState();
  s.set({ busy: label, error: '', note: '' });
  try {
    const out = await fn();
    useDbx.getState().set({ busy: '' });
    return out;
  } catch (e) {
    useDbx.getState().set({ busy: '', error: e instanceof DropboxError ? e.message : `Something went wrong: ${(e as Error).message}` });
    return undefined;
  }
}

const refresh = () => run('Reading your Jobs folders…', async () => useDbx.getState().set({ folders: await listClients() }));

/** Make sure the link still points where the folder is (it may have been moved by hand), and name it Last, First - Location. */
async function placeFolder(p: Project): Promise<Project> {
  const link = p.dropbox!;
  const here = await whereIs(link.id);
  if (!here) throw new DropboxError('This job’s Dropbox folder wasn’t found. It may have been deleted; link it again from the Clients list.');
  const parent = here.path.slice(0, here.path.lastIndexOf('/'));
  const stage = stageByFolder(parent.slice(parent.lastIndexOf('/') + 1))?.id ?? link.stage;
  const want = folderName(clientOf(p));
  let path = here.path;
  if (want && want !== here.name) path = (await moveFolder(link.id, `${parent}/${want}`)).path;
  return { ...p, dropbox: { ...link, path, stage } };
}

/** Saving through the portal works this session (false once it's found not to: not added, not allowed, Dropbox not connected there). */
let portalSaves = true;
/** How the last file went: through the portal, or by the connector. */
let lastVia: 'portal' | 'connector' = 'portal';
/**
 * A job file written over itself through the portal, so Dropbox keeps its version history; with `rev`,
 * only if Dropbox still has that revision. Where the portal can't save, the Dropbox connector does it
 * the older way (the revision checked first, then the file replaced). Returns the new revision.
 */
async function writeJobFile(folder: string, name: string, content: string, rev?: string): Promise<string | null> {
  const path = `${folder}/${name}`;
  if (portalSaves) {
    try { const r = (await saveTextFile(path, /\.html?$/i.test(name) ? asciiHtml(content) : content, rev)).rev; lastVia = 'portal'; return r; }
    catch (e) {
      const pe = e as PortalError;
      // The portal refuses only for reasons the connector can still save around: not set up, not
      // connected, an older portal, or a file outside the folders it saves (it never refuses a conflict
      // this way: CONFLICT is passed on)
      const outside = /Only files in a client|Only Cabinet Studio’s job files/i.test(pe.message);
      if (pe.code === 'tool_error' && !outside && !/isn’t connected to the portal|Unknown tool/i.test(pe.message)) throw new DropboxError(pe.message);
      // Not there or not allowed: stop asking it this session. A file outside its folders: just this one
      if (!outside) portalSaves = false;
    }
  }
  // The connector can't make the check and the write one step: checked here, then written straight
  // after. A save from another device in that moment wouldn't be caught (the portal path would).
  if (rev) { const there = await fileRev(path); if (there && there !== rev) throw new DropboxError(`CONFLICT: ${name} changed in Dropbox.`); }
  lastVia = 'connector';
  await writeFile(folder, name, content);
  return await fileRev(path).catch(() => null);
}

/** Save the client sheet and the design into the client's folder. */
/** Returns false when the save didn't happen (the error is shown), so nothing that follows should replace the design. */
export async function saveToDropbox(extra: { quote?: boolean; orders?: boolean; /** Automatic save: never asks, and never replaces a newer copy in Dropbox (it stops instead). */ quiet?: boolean } = {}): Promise<boolean> {
  const st = useStore.getState();
  if (!st.project.dropbox) return true;
  // A design saved by a newer Cabinet Studio is never written over from here: this copy could drop
  // what it doesn't understand. It can be kept as a separate copy beside it instead.
  if (fromNewerApp(st.project)) return saveCompatibleCopy();
  // Documents that didn't make it last time go again with this save
  const stale = st.project.dropbox.stale ?? [];
  const quiet = !!extra.quiet;
  extra = { quote: extra.quote || stale.includes(QUOTE_FILE), orders: extra.orders || stale.includes(ORDERS_FILE) };
  return (await run('Saving to Dropbox…', async () => {
    const placed = await placeFolder(st.project);
    const now = Date.now();
    const next = { ...placed, dropbox: { ...placed.dropbox!, saved: { ...placed.dropbox!.saved, info: now, design: now, ...(extra.quote ? { quote: now } : {}), ...(extra.orders ? { orders: now } : {}) } } };
    // The design first: it's the one file the job can't be rebuilt without
    const files: JobFile[] = [
      { name: DESIGN_FILE, content: () => JSON.stringify(next) },
      { name: INFO_FILE, content: () => clientInfoDoc(next) },
      // A sold job's agreement is its contract; never overwrite it with the calculated quote
      ...(extra.quote && !next.contract ? [{ name: QUOTE_FILE, content: () => quoteDoc(next) }] : []),
      ...(extra.orders ? [{ name: ORDERS_FILE, content: () => ordersDoc(next) }] : []),
    ];
    const deps = { write: async (folder: string, name: string, content: string) => { await writeJobFile(folder, name, content); }, rev: fileRev, writeDesign: writeJobFile };
    let r;
    try { r = await saveJobFiles(next, files, deps); }
    catch (e) {
      if (!(e instanceof SaveConflict)) throw e;
      if (quiet) throw new DropboxError(`${next.name || 'This job'}’s design in Dropbox was saved from somewhere else since you opened it here, so the automatic save stopped and nothing was replaced. Your work is kept on this device and in the app.`);
      if (!(await askConfirm(`${next.name || 'This job'}’s design in Dropbox was saved from somewhere else (another device or window) since you opened it here. Saving now replaces that version with this one; Dropbox keeps the replaced copy in Deleted files. Save over it?`, 'Save over it'))) throw new DropboxError('Not saved: the design in Dropbox changed somewhere else. Open the client again to load that version, or save again to replace it.');
      r = await saveJobFiles(next, files, deps, true);
    }
    // Only what was written counts as saved
    const key: Record<string, string> = { [DESIGN_FILE]: 'design', [INFO_FILE]: 'info', [QUOTE_FILE]: 'quote', [ORDERS_FILE]: 'orders' };
    const saved = { ...placed.dropbox!.saved };
    for (const n of r.saved) saved[key[n]] = now;
    // What was meant to be written and wasn't: out of date until the next save, which retries it
    const missed = files.map((f) => f.name).filter((n) => !r.saved.includes(n));
    const after = { ...next, dropbox: { ...next.dropbox!, saved, rev: r.rev ?? undefined, via: lastVia, stale: missed.length ? missed : undefined } };
    useStore.getState().transient(() => after);
    // The job's summary for the dashboard, as just saved (best effort: the save itself is what matters)
    void saveSummary(summarize(after, after.dropbox!.stage)).catch(() => undefined);
    const how = lastVia === 'portal' ? '' : ' (through the Dropbox connector: the design was checked for changes from other devices just before it was written, not in the same step)';
    useDbx.getState().set({ note: `Saved to ${after.dropbox!.path}${how}`, savedSig: sig(after), ...(r.failed ? { error: `The design was saved, but ${missed.join(', ')} ${missed.length > 1 ? 'weren’t' : 'wasn’t'}: ${r.failed.error} ${missed.length > 1 ? 'They’re' : 'It’s'} marked out of date; Save again to retry.` } : {}) });
    return true;
  })) === true;
}

/**
 * A design from a newer Cabinet Studio, kept as a separate copy this version can open: the original
 * design file isn't touched. Returns true once the copy is saved (so leaving the job is safe).
 */
async function saveCompatibleCopy(): Promise<boolean> {
  const p = useStore.getState().project;
  if (!(await askConfirm(`${p.name || 'This design'} was saved by a newer Cabinet Studio. Saving it from this one could lose what this version doesn’t know about, so the original stays as it is. Save your changes as a separate copy in the same folder instead? (Reload the page to get the newest Cabinet Studio and keep working on the original.)`, 'Save a separate copy'))) {
    useDbx.getState().set({ error: 'Not saved: this design is from a newer Cabinet Studio. Reload to update, or save a separate copy.' });
    return false;
  }
  return (await run('Saving a separate copy…', async () => {
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    const name = `Cabinet Studio design (separate copy ${stamp}).json`;
    await writeFile(p.dropbox!.path, name, JSON.stringify({ ...p, version: SCHEMA_VERSION }));
    useDbx.getState().set({ note: `Saved as ${name}. The original design file is unchanged.`, savedSig: sig(p) });
    return true;
  })) === true;
}

/** Before another client replaces this design: save it, and if that fails, stop and say so. */
async function saveBeforeLeaving(): Promise<boolean> {
  const cur = useStore.getState().project;
  if (await saveToDropbox()) return true;
  const err = useDbx.getState().error;
  useDbx.getState().set({ error: `${cur.name} wasn’t saved, so it’s still open and nothing was replaced. ${err}` });
  return false;
}

/** A design with something in it: cabinets, or other rooms. */
const hasWork = (p: Project) => p.cabinets.length > 0 || (p.rooms ?? []).length > 0;

/**
 * Put the design open now (not in anyone's folder yet: drawn before the client was set up, or sent to
 * the inbox) into a client's existing folder. The folder's client details fill in what the design
 * lacks, so saving keeps the folder's name. Asks first if the folder's own design has cabinets.
 */
async function bringIntoFolder(f: DbxEntry, stage: StageId): Promise<boolean> {
  const cur = useStore.getState().project;
  const text = await run(`Reading ${f.name}…`, () => readFile(`${f.path}/${DESIGN_FILE}`));
  if (text === undefined) return false;
  let there: Project | null = null;
  try { there = text ? normalize(JSON.parse(text) as Project) : null; } catch { there = null; }
  if (there && hasWork(there) && !(await askConfirm(`${f.name} already has a design with ${there.cabinets.length} cabinets. Replace it with the design open now? (Dropbox keeps the old version in its file history.)`, 'Replace it'))) return false;
  const fromFolder = there ? clientOf(there) : { ...emptyClient, ...parseFolderName(f.name) };
  const mine = clientOf(cur);
  // The folder's details, with anything filled in on the open design on top (blanks don't wipe them)
  const client = { ...fromFolder, ...Object.fromEntries(Object.entries(mine).filter(([, v]) => (Array.isArray(v) ? v.length : v !== '' && v != null))) } as ClientInfo;
  const p: Project = { ...cur, name: cur.name || f.name, client, dropbox: { id: f.id, path: f.path, stage } };
  useStore.getState().loadProject(p);
  const ok = await saveToDropbox();
  if (ok) useDbx.getState().set({ note: `The design is now in ${f.name} and saved there.` });
  return ok;
}

/** Open a client folder: its saved design if there is one, else a new job for that client. */
export async function openFolder(f: DbxEntry, stage: StageId) {
  const st = useStore.getState();
  const cur = st.project;
  const same = cur.dropbox?.id === f.id;
  // A design that isn't in anyone's folder yet: offer to put it in this one
  if (!cur.dropbox && hasWork(cur)) {
    if (await askConfirm(`The design open now (${cur.name || 'not named'}) isn’t in Dropbox yet. Put it in ${f.name}?`, 'Put it in this folder')) { await bringIntoFolder(f, stage); return; }
    if (!(await askConfirm(`Open ${f.name} instead? The design open now closes without being saved. (Use Project file first if you want to keep a copy.)`, 'Open client'))) return;
  }
  if (same) {
    // Clicking the open client reloads its saved design (after asking, if there are unsaved changes)
    if (sig(cur) !== useDbx.getState().savedSig && !(await askConfirm(`Reload ${f.name} from Dropbox? Changes since it was last saved will be lost.`, 'Reload'))) return;
  } else if (cur.dropbox && !(await saveBeforeLeaving())) return;
  await run(`Opening ${f.name}…`, async () => {
    const text = await readFile(`${f.path}/${DESIGN_FILE}`);
    let p: Project;
    if (text) {
      try { p = normalize(JSON.parse(text) as Project); }
      catch { throw new DropboxError(`The saved design in ${f.name} couldn’t be read, so it wasn’t opened (nothing was changed).`); }
    } else {
      const c = { ...emptyClient, ...parseFolderName(f.name) };
      p = { ...normalize({ ...sampleProject(), cabinets: [] }), name: f.name, client: c };
    }
    // The revision just read, so a save can tell if another device saves in the meantime
    const rev = text ? await fileRev(`${f.path}/${DESIGN_FILE}`).catch(() => null) : null;
    p = { ...p, dropbox: { ...p.dropbox, id: f.id, path: f.path, stage, rev: rev ?? undefined } };
    useStore.getState().loadProject(p);
    // A new design: point out a room scan already in the folder, ready to start from
    let scan = '';
    if (!text) try { scan = (await listFolder(f.path)).find((e) => /^Room scan .*\.json$/i.test(e.name))?.name ?? ''; } catch { /* the note just won't mention it */ }
    useDbx.getState().set({ savedSig: text ? sig(p) : '', note: text ? `Opened ${f.name}: ${p.cabinets.length} cabinets. Design is ready.` : `Opened ${f.name}; no saved design there yet, so this is a new one.${scan ? ` Its folder has a room scan (${scan}): in Design, Room → Start from photos → Room scan to start from it.` : ''}` });
  });
}

/**
 * Start a new client: their folder in To quote. A design open now that isn't in anyone's folder yet
 * (drawn before the client was set up, or sent to the inbox) goes into the new folder with them.
 */
async function newClient(c: ClientInfo) {
  const st = useStore.getState();
  const keep = !st.project.dropbox && (st.project.cabinets.length > 0 || (st.project.rooms ?? []).length > 0);
  if (st.project.dropbox && !(await saveBeforeLeaving())) return;
  if (keep && !(await askConfirm(`The design open now (${st.project.name || 'not named'}) isn’t in Dropbox yet. It goes into ${folderName(c)}’s new folder. To start this client with a blank design instead, click New (top right) first.`, 'Create folder with this design'))) return;
  // A folder of that name already in To quote: offer it instead of failing
  const existing = (useDbx.getState().folders?.quote ?? []).find((f) => f.name.toLowerCase() === folderName(c).toLowerCase());
  if (existing) {
    if (keep) await bringIntoFolder(existing, 'quote');
    else useDbx.getState().set({ error: `${existing.name} is already in To quote. Click it in the list to open it.` });
    return;
  }
  await run('Creating the client folder…', async () => {
    const folder = await createClientFolder('quote', folderName(c));
    const from = keep ? useStore.getState().project : normalize({ ...sampleProject(), cabinets: [] });
    const p: Project = { ...from, name: folderName(c), client: { ...clientOf(from), ...c, metOn: c.metOn || clientOf(from).metOn || new Date().toLocaleDateString('en-US') }, dropbox: { id: folder.id, path: folder.path, stage: 'quote' } };
    useStore.getState().loadProject(p);
    await writeFile(folder.path, INFO_FILE, clientInfoDoc(p));
    await writeFile(folder.path, DESIGN_FILE, JSON.stringify(p));
    useDbx.getState().set({ note: `Created ${folder.path}`, savedSig: sig(p) });
    await listClients().then((folders) => useDbx.getState().set({ folders })).catch(() => undefined);
  });
}

/* ---------- Left: every client, by stage ---------- */

export function ClientsSide() {
  const { folders, busy, error, note } = useDbx();
  const project = useStore((s) => s.project);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<ClientInfo>(emptyClient);
  const [open, setOpen] = useState<Record<string, boolean>>({ quote: true, sold: true, progress: true });
  useEffect(() => { if (!folders) refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Proposals on the portal, to split To quote into to build / sent, waiting / signed
  const [jobs, setJobs] = useState<JobStatus[] | null>(null);
  const [files, setFiles] = useState<Map<string, { name: string; modified: number }[]>>(new Map());
  const [scan, setScan] = useState(0);
  useEffect(() => { if (folders) listJobs().then(setJobs, () => setJobs([])); }, [folders]);
  useEffect(() => { if (folders) filesByClient('quote').then(setFiles, () => setFiles(new Map())); }, [folders, scan]);
  // A proposal sent outside the portal (emailed, printed): leave a note in the folder so it sorts as sent
  const markSent = async (f: DbxEntry) => {
    const day = new Date().toISOString().slice(0, 10);
    try { await writeFile(f.path, `${MARK_PREFIX}${day}.txt`, `Proposal sent to the client on ${day}, outside the client portal. Cabinet Studio uses this note to sort the To quote folder.`); setScan((n) => n + 1); }
    catch (e) { alert((e as Error).message); }
  };
  const match = (n: string) => !q.trim() || n.toLowerCase().includes(q.trim().toLowerCase());
  return (
    <aside className="sidebar">
      <div className="side-body">
        <Section title="Clients" aside={<button className="mini" onClick={refresh} disabled={!!busy}>Refresh</button>}>
          <div className="order-actions"><button className="primary" onClick={() => { setDraft(project.dropbox ? emptyClient : { ...emptyClient, ...clientOf(project) }); setAdding(true); }}>New client</button></div>
          {adding && (
            <form className="new-client" onSubmit={(e) => { e.preventDefault(); if (!draft.last.trim()) return; setAdding(false); newClient(draft); }}>
              <div className="grid2">
                <Field label="Last name" htmlFor="nc-last"><input id="nc-last" autoFocus value={draft.last} onChange={(e) => setDraft({ ...draft, last: e.target.value })} /></Field>
                <Field label="First name" htmlFor="nc-first"><input id="nc-first" value={draft.first} onChange={(e) => setDraft({ ...draft, first: e.target.value })} /></Field>
              </div>
              <Field label="Town" htmlFor="nc-loc"><input id="nc-loc" value={draft.location} placeholder="West Boylston" onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></Field>
              <p className="hint">Folder: {JOBS_ROOT}/To quote/<b>{folderName(draft) || '…'}</b>{!project.dropbox && (project.cabinets.length > 0 || (project.rooms ?? []).length > 0) ? ` The design open now (${project.name || 'not named'}) goes in it.` : ''}</p>
              <div className="order-actions"><button type="button" onClick={() => setAdding(false)}>Cancel</button><button className="primary" disabled={!draft.last.trim()}>Create folder</button></div>
            </form>
          )}
          <input type="search" aria-label="Find a client" placeholder="Find a client" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginTop: 8 }} />
        </Section>
        <ComingUp openClient={(id, stage) => {
          const f = folders && Object.values(folders).flat().find((x) => x.id === id);
          if (f) openFolder(f, (stages.find((x) => (folders[x.id] ?? []).some((y) => y.id === id))?.id ?? stage) as StageId);
        }} />
        {busy && <p className="hint" role="status">{busy}</p>}
        {error && <p className="warn" role="status">{error}</p>}
        {note && !error && !busy && <p className="ok" role="status">{note}</p>}
        {!folders && !busy && <p className="hint">Open Cabinet Studio on claude.ai with Dropbox connected, then press Refresh.</p>}
        {folders && stages.map((s) => {
          const list = (folders[s.id] ?? []).filter((f) => match(f.name));
          if (!list.length && q) return null;
          return (
            <details key={s.id} className="stage-group" open={!!open[s.id] || !!q} onToggle={(e) => setOpen({ ...open, [s.id]: (e.target as HTMLDetailsElement).open })}>
              <summary>{s.folder} <span className="muted">{(folders[s.id] ?? []).length}</span></summary>
              {s.id === 'quote' && jobs ? (() => {
                // To quote, split by where each stands: still to build, sent and waiting (oldest first), signed
                const st = quoteStates(folders[s.id] ?? [], jobs, files);
                const item = (f: DbxEntry) => {
                  const q = st.get(f.id)!;
                  return (
                    <li key={f.id}>
                      <button className={project.dropbox?.id === f.id ? 'on' : ''} onClick={() => openFolder(f, s.id)} disabled={!!busy}>{f.name}</button>
                      {q.kind !== 'build' && <span className={`queue-note${q.kind === 'signed' || (q.kind === 'sent' && q.followUp) ? ' due' : ''}`}>{sentText(q)}</span>}
                      {q.kind === 'build' && <button className="link-btn queue-mark" onClick={() => markSent(f)} disabled={!!busy}>Mark as sent</button>}
                    </li>
                  );
                };
                const groups = [
                  { title: 'Proposal to build', items: list.filter((f) => st.get(f.id)?.kind === 'build') },
                  { title: 'Sent, waiting on the customer', items: list.filter((f) => st.get(f.id)?.kind === 'sent').sort((a, b) => (st.get(b.id) as { days: number }).days - (st.get(a.id) as { days: number }).days) },
                  { title: 'Signed: move to Sold Jobs', items: list.filter((f) => st.get(f.id)?.kind === 'signed') },
                ].filter((g) => g.items.length);
                return (
                  <>
                    {groups.map((g) => (
                      <div key={g.title} className="queue-group">
                        <div className="queue-head">{g.title} <span className="muted">{g.items.length}</span></div>
                        <ul className="client-list">{g.items.map(item)}</ul>
                      </div>
                    ))}
                    {!list.length && <p className="muted">None</p>}
                    <p className="hint">Sent means on the client portal, a Word or PDF quote in the folder, or marked sent. Sent {FOLLOW_UP_DAYS}+ days ago and not signed: follow up.</p>
                  </>
                );
              })() : (
              <ul className="client-list">
                {list.map((f) => (
                  <li key={f.id}><button className={project.dropbox?.id === f.id ? 'on' : ''} onClick={() => openFolder(f, s.id)} disabled={!!busy}>{f.name}</button></li>
                ))}
                {!list.length && <li className="muted">None</li>}
              </ul>
              )}
            </details>
          );
        })}
      </div>
    </aside>
  );
}

/* ---------- Middle: the client sheet, made for filling in on an iPad at the first meeting ---------- */

export function ClientMain() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const c = clientOf(project);
  const link = project.dropbox;
  const put = (patch: Partial<ClientInfo>) => commit((p) => ({ ...p, client: { ...clientOf(p), ...patch } }));
  const putM = (id: string, patch: Partial<Measurement>) => put({ measurements: c.measurements.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const text = (k: keyof ClientInfo, label: string, opts: { type?: string; placeholder?: string; wide?: boolean } = {}) => (
    <Field label={label} htmlFor={`cl-${k}`}>
      <input id={`cl-${k}`} type={opts.type ?? 'text'} value={String(c[k] ?? '')} placeholder={opts.placeholder} onChange={(e) => put({ [k]: e.target.value } as Partial<ClientInfo>)} />
    </Field>
  );
  return (
    <main className="stage client-stage">
      <div className="client-sheet">
        <header className="client-head">
          <div>
            <h2>{clientName(c) || 'New client'}</h2>
            <p className="muted">{link ? link.path : 'Not saved to Dropbox yet. If the client already has a folder, click it in the list on the left to put this design in it; otherwise click New client.'}</p>
          </div>
          <SaveButton />
        </header>

        <section className="sheet-sec">
          <h3>Contact</h3>
          <div className="grid3">
            {text('first', 'First name')}
            {text('last', 'Last name')}
            {text('partner', 'Spouse / partner')}
          </div>
          <div className="grid3">
            {text('address', 'Project address', { placeholder: 'Street address' })}
            {text('location', 'Town (for the folder name)')}
            {text('metOn', 'First meeting', { placeholder: 'Date' })}
          </div>
          <div className="grid3">
            {text('phone', 'Cell', { type: 'tel' })}
            {text('phone2', 'Other phone', { type: 'tel' })}
            {text('email', 'Email', { type: 'email' })}
          </div>
          {text('source', 'How they found us')}
        </section>

        <LeadSection lead={c.lead} onChange={(lead) => put({ lead })} />

        <section className="sheet-sec meeting-start">
          <button className="primary" onClick={() => useStore.getState().setMeeting(true)}>Start meeting</button>
          <span className="hint">Full screen for the iPad: notes, sketches, measuring (laser ready), site conditions and photos, saved to this client’s folder.</span>
        </section>

        <ClientAppointments />

        <ClientPhotos />

        <section className="sheet-sec">
          <h3>Project scope</h3>
          <textarea id="cl-scope" aria-label="Project scope" rows={7} value={c.scope} placeholder="What they want, in your words: rooms, built-ins, style, finish, budget, timing…" onChange={(e) => put({ scope: e.target.value })} />
        </section>

        <ContractSection />

        <ClientPortal />

        <JobBusiness />

        <ConsultationReview />

        <section className="sheet-sec">
          <h3>Measurements</h3>
          <table className="meas">
            <thead><tr><th>What</th><th>Size</th><th>Notes</th><th></th></tr></thead>
            <tbody>
              {c.measurements.map((m) => (
                <tr key={m.id}>
                  <td><input aria-label="What" value={m.what} placeholder="Wall, window, ceiling…" onChange={(e) => putM(m.id, { what: e.target.value })} /></td>
                  <td><input aria-label="Size" value={m.size} placeholder={'Width × height'} onChange={(e) => putM(m.id, { size: e.target.value })} /></td>
                  <td><input aria-label="Notes" value={m.note} onChange={(e) => putM(m.id, { note: e.target.value })} /></td>
                  <td><button className="icon-btn" aria-label="Remove" onClick={() => put({ measurements: c.measurements.filter((x) => x.id !== m.id) })}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="order-actions"><button onClick={() => put({ measurements: [...c.measurements, { id: uid('m'), what: '', size: '', note: '' }] })}>Add measurement</button></div>
          <p className="hint">Sketches and photos: save them straight into the client’s folder with the Dropbox app (camera or document scanner). Room photos for the design go in Present.</p>
        </section>

        <section className="sheet-sec">
          <h3>Notes</h3>
          <textarea id="cl-notes" aria-label="Notes" rows={4} value={c.notes} onChange={(e) => put({ notes: e.target.value })} />
        </section>

        <section className="sheet-sec">
          <h3>To do</h3>
          <ul className="todo-list">
            {c.todos.map((t) => (
              <li key={t.id}>
                <input type="checkbox" aria-label="Done" checked={t.done} onChange={(e) => put({ todos: c.todos.map((x) => (x.id === t.id ? { ...x, done: e.target.checked } : x)) })} />
                <input aria-label="To do" value={t.text} onChange={(e) => put({ todos: c.todos.map((x) => (x.id === t.id ? { ...x, text: e.target.value } : x)) })} />
                <button className="icon-btn" aria-label="Remove" onClick={() => put({ todos: c.todos.filter((x) => x.id !== t.id) })}>×</button>
              </li>
            ))}
          </ul>
          <div className="order-actions"><button onClick={() => put({ todos: [...c.todos, { id: uid('t'), text: '', done: false }] })}>Add to do</button></div>
        </section>
      </div>
    </main>
  );
}

function SaveButton() {
  const { busy, error, note, savedSig } = useDbx();
  const project = useStore((s) => s.project);
  const link = project.dropbox;
  const dirty = !!link && sig(project) !== savedSig;
  return (
    <div className="save-box">
      <button className="primary" disabled={!link || !!busy} onClick={() => saveToDropbox()}>{busy || 'Save to Dropbox'}</button>
      {dirty && !busy && <p className="muted">Unsaved changes</p>}
      {error && <p className="warn" role="status">{error}</p>}
      {note && !error && <p className="ok" role="status">{note}</p>}
      {link && <VersionHistory />}
    </div>
  );
}

/**
 * The design's saved versions in Dropbox (kept since saves went through the portal: each save is a new
 * version of the same file). Opening one keeps the design open now as a recovery copy; saving then
 * makes the opened one the current version.
 */
function VersionHistory() {
  const project = useStore((s) => s.project);
  const [list, setList] = useState<{ rev: string; server_modified: string; size: number }[] | null>(null);
  const [msg, setMsg] = useState('');
  const path = `${project.dropbox!.path}/${DESIGN_FILE}`;
  const load = async () => {
    setMsg('Reading the versions…');
    try { setList((await fileRevisions(path, 20)).revisions); setMsg(''); }
    catch (e) { setMsg((e as Error).message); }
  };
  const open = async (rev: string, when: string) => {
    if (!(await askConfirm(`Open the version saved ${when}? The design open now is kept as a recovery copy (Project file). Save to make the opened version the current one.`, 'Open that version'))) return;
    try {
      const { content } = await readFileRevision(path, rev);
      const old = normalize(JSON.parse(content) as Project);
      const latest = list?.[0]?.rev;
      // Still this job's folder; the latest revision is what a save replaces
      useStore.getState().loadProject({ ...old, dropbox: { ...project.dropbox!, ...(latest ? { rev: latest } : {}) } });
      setMsg(`Opened the version saved ${when}. Save to keep it as the current version.`);
    } catch (e) { setMsg(`Couldn’t open it: ${(e as Error).message}`); }
  };
  const day = (t: string) => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <details className="snapshots" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !list) void load(); }}>
      <summary className="hint">Earlier versions in Dropbox</summary>
      {msg && <p className="hint">{msg}</p>}
      {list && !list.length && <p className="hint">No earlier versions yet.</p>}
      {list && list.length > 0 && <ul>{list.map((r, i) => <li key={r.rev}>{day(r.server_modified)} <span className="muted">({Math.round(r.size / 1024)} KB{i === 0 ? ', current' : ''})</span>{i > 0 && <> <button className="mini" onClick={() => void open(r.rev, day(r.server_modified))}>Open</button></>}</li>)}</ul>}
    </details>
  );
}

/* ---------- Right: stage and documents ---------- */

export function ClientPanel() {
  const project = useStore((s) => s.project);
  const link = project.dropbox;
  const { busy } = useDbx();
  const [files, setFiles] = useState<DbxEntry[] | null>(null);
  const rel = releaseOf(project);
  const loadFiles = () => { if (link) run('Listing files…', async () => setFiles(await listFolder(link.path))); };
  useEffect(() => { setFiles(null); }, [link?.id]);

  const moveTo = (stage: StageId) => link && run(`Moving to ${stageById(stage).folder}…`, async () => {
    const placed = await placeFolder(useStore.getState().project);
    const name = placed.dropbox!.path.slice(placed.dropbox!.path.lastIndexOf('/') + 1);
    const moved = await moveFolder(placed.dropbox!.id, `${JOBS_ROOT}/${stageById(stage).folder}/${name}`);
    useStore.getState().commit((p) => logActivity({ ...p, dropbox: { ...placed.dropbox!, path: moved.path, stage } }, 'status', `Moved to ${stageById(stage).folder}`));
    useDbx.getState().set({ note: `Moved to ${moved.path}` });
    await listClients().then((folders) => useDbx.getState().set({ folders })).catch(() => undefined);
  });
  // The next stage the job's own progress points to
  const suggest: StageId | null = !link ? null
    : link.stage === 'quote' && rel.depositDate ? 'sold'
      : null;
  // A document the last save didn't write, or one written before the design's latest save
  const docNote = (file: string, k: string) => link?.stale?.includes(file) ? <span className="warn-text"> · not saved last time: out of date</span>
    : link?.saved?.[k] && link.saved.design && link.saved[k] < link.saved.design ? <span> · from before the latest design save</span> : null;
  const when = (k: string) => (link?.saved?.[k] ? new Date(link.saved[k]).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'not yet');

  return (
    <aside className="panel">
      <div className="panel-body">
        {!link ? (
          <>
          <Section title="Dropbox">
            <p className="hint">Start with New client, or open a client’s folder from the list. Their folder lives in {JOBS_ROOT}, in the folder for its stage.</p>
          </Section>
          {/* W6 (UX-34): the column shows where a job goes from here, instead of one line */}
          <Section title="A job’s stages">
            <ol className="stage-steps">{stages.map((st) => <li key={st.id}>{st.folder}</li>)}</ol>
            <p className="hint">Saving a new client makes their folder under the first stage. Once a client is open, this column moves the folder from stage to stage, lists its files and shows when each document was last saved.</p>
          </Section>
          </>
        ) : (
          <>
            <Section title="Stage">
              <div className="stage-pick" role="radiogroup" aria-label="Stage">
                {stages.map((s) => (
                  <button key={s.id} role="radio" aria-checked={link.stage === s.id} className={link.stage === s.id ? 'on' : ''} disabled={!!busy} onClick={() => link.stage !== s.id && moveTo(s.id)}>{s.folder}</button>
                ))}
              </div>
              {suggest && <p className="hint">Deposit recorded. <button className="mini" onClick={() => moveTo(suggest)}>Move to {stageById(suggest).folder}</button></p>}
              <p className="hint">Picking a stage moves the client’s folder in Dropbox.</p>
            </Section>
            <Section title="Documents in the folder">
              <table className="doc-table">
                <tbody>
                  <tr><td>Client info</td><td className="muted">{when('info')}{docNote(INFO_FILE, 'info')}</td><td></td></tr>
                  <tr><td>Design file</td><td className="muted">{when('design')}</td><td></td></tr>
                  <tr><td>Quote & purchase agreement</td><td className="muted">{project.contract ? 'Sold: the contract is the agreement' : <>{when('quote')}{docNote(QUOTE_FILE, 'quote')}</>}</td><td>{!project.contract && <button className="mini" disabled={!!busy} onClick={() => saveToDropbox({ quote: true })}>Save</button>}</td></tr>
                  <tr><td>Orders (Eagle, hardware)</td><td className="muted">{when('orders')}{docNote(ORDERS_FILE, 'orders')}</td><td><button className="mini" disabled={!!busy || !project.cabinets.length} onClick={() => saveToDropbox({ orders: true })}>Save</button></td></tr>
                </tbody>
              </table>
              <p className="hint">Save to Dropbox writes the client info and the design every time. The quote opens in Word or a browser and prints to PDF on your letterhead layout.</p>
            </Section>
            <Section title="Everything in the folder" aside={<button className="mini" onClick={loadFiles} disabled={!!busy}>List</button>}>
              {files ? (
                <ul className="file-list">{files.map((f) => <li key={f.id}>{f.type === 'file' ? '' : '📁 '}{f.name}</li>)}{!files.length && <li className="muted">Empty</li>}</ul>
              ) : <p className="hint">Press List to see photos, sketches and documents saved there.</p>}
            </Section>
          </>
        )}
      </div>
    </aside>
  );
}
