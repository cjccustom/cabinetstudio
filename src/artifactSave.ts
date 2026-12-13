// Keeps the open design in the artifact's database as well as on this device (model/artifactCopy.ts says why),
// and opens it from there when this device has lost its copy. The device copy and its window coordination
// (store.ts) are unchanged: this adds the copy that survives Safari quitting, and the status says which copies
// hold the latest change.
import { create } from 'zustand';
import { decideStart, readCopy, readHead, sha256Hex, writeCopy, type CopyDb, type CopyHead } from './model/artifactCopy';
import { normalize, savedCopy, startupRecovered, useLocalSave, useStore } from './store';
import { takeSnapshot } from './snapshots';
import type { Project } from './model/types';

/**
 * off: no artifact database here (a local file, or a runtime without it): only the device copy exists.
 * starting: reading the saved copy. saving: a change isn't in the saved copy yet. saved: it is (at = when).
 * failed: the last attempt didn't reach it (retried; `error` says why). conflict: another device saved a different
 * version since this one last saw it. damaged: the saved copy didn't verify, so it was not opened.
 */
export type ArtifactSaveState = 'off' | 'starting' | 'saving' | 'saved' | 'failed' | 'conflict' | 'damaged';
export const useArtifactSave = create<{ state: ArtifactSaveState; at: number; error: string; restored: number; other: CopyHead | null; openedFrom: 'device' | 'artifact' | 'artifact, newer from another device' | 'new' }>(() => ({ state: 'off', at: 0, error: '', restored: 0, other: null, openedFrom: 'device' }));

/** The committed revision this device last saw (kept with the device copy, so both go together). */
const BASE_KEY = 'cabinet-studio.artifact.base';
const readBase = () => { try { return localStorage.getItem(BASE_KEY); } catch { return null; } };
const writeBase = (h: string) => { try { localStorage.setItem(BASE_KEY, h); } catch { /* blocked: kept in memory */ } };

const device = Math.random().toString(36).slice(2, 10);
let db: CopyDb | null = null;
let base: string | null = null;
let ready = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> = Promise.resolve();
let wanted: string | null = null;
let retryMs = 0;

const set = useArtifactSave.setState;
const DEBOUNCE_MS = 1200;

/** Open text from the saved copy as the design (the device copy follows through the normal save). */
function open(text: string, why: string | null) {
  const project = normalize(JSON.parse(text) as Project);
  if (why) takeSnapshot(useStore.getState().project, why);
  useStore.setState({ project, selectedId: null });
}

async function commit(text: string, force = false) {
  if (!db) return;
  try {
    const r = await writeCopy(db, text, { base, device, force });
    if (r.ok) {
      base = r.head.hash; writeBase(base); retryMs = 0;
      if (wanted === text) wanted = null;
      if (!wanted) set({ state: 'saved', at: Date.now(), error: '', other: null });
      return;
    }
    if (r.why === 'conflict') { wanted = null; set({ state: 'conflict', other: r.head, error: '' }); return; }
    schedule(2_000); // another window holds the lease for a moment: still saving
    return;
  } catch (e) {
    const code = (e as { code?: string })?.code;
    const error = code === 'quota_exceeded' ? 'The artifact’s storage is full.' : code === 'revoked' || code === 'not_granted' ? 'This view can’t write to the artifact’s storage.' : (e as Error)?.message || 'The saved copy couldn’t be reached.';
    set({ state: 'failed', error });
    if (code === 'revoked' || code === 'not_granted' || code === 'invalid_argument') return; // retrying can't help
    retryMs = Math.min(60_000, retryMs ? retryMs * 3 : 5_000);
    schedule(retryMs);
  }
}

/** Save the latest change to the artifact soon, one save at a time, latest first. */
function schedule(ms = DEBOUNCE_MS) {
  if (!ready || !db) return;
  const s = useArtifactSave.getState().state;
  if (s === 'conflict' || s === 'damaged') return; // waits for the person's choice
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    running = running.then(async () => {
      const text = wanted;
      if (text) await commit(text);
    });
  }, ms);
}

function want(text: string | null) {
  if (!text || !ready) return;
  wanted = text;
  const s = useArtifactSave.getState().state;
  if (s !== 'conflict' && s !== 'damaged') set({ state: 'saving' });
  schedule();
}

/** Every change kept on this device, or every change at all where this device can't keep one. */
function watch() {
  useLocalSave.subscribe((s, prev) => { if (s.at !== prev.at) want(savedCopy()); });
  useStore.subscribe((s, prev) => {
    if (s.project === prev.project || s.dragging) return;
    const l = useLocalSave.getState();
    if (l.error || l.held) want(JSON.stringify(s.project));
  });
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && wanted) schedule(0); });
}

/** Start once: read the saved copy, then reconcile it with this device's (decideStart). */
export async function startArtifactSave(runtime?: { use(n: string): Promise<unknown> }) {
  const claude = runtime ?? (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
  try { db = claude?.use ? ((await claude.use('db')) as CopyDb | null) : null; } catch { db = null; }
  if (!db) return; // state stays off: the device copy is the only copy
  set({ state: 'starting' });
  await startupRecovered;
  const local = savedCopy();
  if (!local) set({ openedFrom: 'new' });
  const untouched = () => savedCopy() === local && !useStore.getState().past.length;
  base = readBase();
  let saved: { head: CopyHead; text: string } | null = null;
  try { saved = await readCopy(db); }
  catch (e) {
    if ((e as Error)?.message === 'damaged') { ready = true; watch(); set({ state: 'damaged', other: await readHead(db).catch(() => null) }); return; }
    ready = true; watch(); set({ state: 'failed', error: 'The saved copy couldn’t be read.' }); want(local ?? JSON.stringify(useStore.getState().project)); return;
  }
  const localHash = local ? await sha256Hex(local) : null;
  let d = decideStart({ localHash, base, head: saved?.head ?? null });
  if ((d === 'restore' || d === 'adopt') && !untouched()) d = 'diverged'; // a change made while it was being read
  ready = true;
  watch();
  if (d === 'same') { base = saved!.head.hash; writeBase(base); set({ state: 'saved', at: saved!.head.at }); return; }
  if (d === 'restore' || d === 'adopt') {
    base = saved!.head.hash; writeBase(base);
    set({ openedFrom: d === 'adopt' ? 'artifact, newer from another device' : 'artifact' });
    open(saved!.text, d === 'adopt' ? 'This device’s version, before opening the newer one saved from another device' : null);
    set({ state: 'saved', at: saved!.head.at, restored: Date.now() });
    return;
  }
  if (d === 'diverged') { set({ state: 'conflict', other: saved!.head }); return; }
  want(local ?? JSON.stringify(useStore.getState().project)); // upload
}

/** Resolve a conflict or a damaged copy: save this device's version over the saved copy. */
export function keepThisDevice(): Promise<void> {
  const text = savedCopy() ?? JSON.stringify(useStore.getState().project);
  wanted = text;
  set({ state: 'saving', other: null });
  running = running.then(() => commit(text, true));
  return running;
}

/** …or open the saved copy; this device's version is kept as a recovery copy. */
export async function openSavedCopy(): Promise<boolean> {
  if (!db) return false;
  try {
    const c = await readCopy(db);
    if (!c) return false;
    base = c.head.hash; writeBase(base); wanted = null;
    open(c.text, 'This device’s version, replaced by the copy saved in the artifact');
    set({ state: 'saved', at: c.head.at, other: null, error: '' });
    return true;
  } catch { set({ state: 'damaged' }); return false; }
}

/** Try again now (the status's retry). */
export function retryArtifactSave() { if (!wanted) wanted = savedCopy() ?? JSON.stringify(useStore.getState().project); retryMs = 0; set({ state: 'saving' }); schedule(0); }

/** Resolves once the save asked for so far has been attempted (tests). */
export const artifactSavesSettled = async () => { while (timer) await new Promise((r) => setTimeout(r, 50)); await running; };

/**
 * Where the design is kept, as yes/no facts for diagnosing a lost save (no design content): whether this page runs
 * in a cross-site frame (where Safari keeps storage only for the session), what this device holds, and whether the
 * artifact's saved copy matches it. Shown by File › Storage check, before and after quitting the browser.
 */
export async function storageReport(): Promise<Record<string, string | boolean | null>> {
  let crossSite: boolean | null = null;
  try { crossSite = window.top !== window && !window.top!.location.href; } catch { crossSite = true; }
  const local = (() => { try { return localStorage.getItem('cabinet-studio.project.v1'); } catch { return null; } })();
  let register: boolean | null = null;
  try { const dbs = await (indexedDB as IDBFactory & { databases?(): Promise<{ name?: string }[]> }).databases?.(); register = dbs ? dbs.some((d) => d.name === 'cabinet-studio.save-register') : null; } catch { register = null; }
  let persisted: boolean | null = null;
  try { persisted = (await navigator.storage?.persisted?.()) ?? null; } catch { persisted = null; }
  let access: boolean | null = null;
  try { access = (await (document as Document & { hasStorageAccess?(): Promise<boolean> }).hasStorageAccess?.()) ?? null; } catch { access = null; }
  const st = useArtifactSave.getState();
  let head: CopyHead | null = null;
  try { head = db ? await readHead(db) : null; } catch { head = null; }
  return {
    'Cross-site frame (Safari keeps its storage only until it quits)': crossSite,
    'Design on this device': !!local,
    'Save register on this device (IndexedDB)': register,
    'Device storage marked persistent': persisted,
    'Storage access granted to this frame': access,
    'Artifact database available': !!db,
    'Saved copy in the artifact': !!head,
    'Saved copy matches this device': head && local ? head.hash === (await sha256Hex(local)) : null,
    'Saved copy status': st.state,
    'Design opened from': st.openedFrom,
  };
}
