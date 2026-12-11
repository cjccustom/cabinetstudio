// Consolidation (CS-660): the check-before-write race between windows. localStorage reads and writes are each
// atomic, but "read, compare, write" is not: two windows in different browser processes can both read the
// copy they know, both decide to write, and the second silently replaces the first. IndexedDB readwrite
// transactions on the same store are serialized across every window and tab of the origin, so the
// compare-and-set of the saved copy's token happens there, and only the window that wins it writes the
// working copy. Where IndexedDB isn't available (some private windows), the synchronous localStorage check
// of W9 stage 6 still applies.

import { decideSave, saveToken, type SaveDecision, type SaveRegister } from './saveGuard';

const DB = 'cabinet-studio.save-register';
const STORE = 'head';
const KEY = 'project';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
}

/** The token of the copy last written through the register, and when. */
export interface Head { token: string; at: number }
/** How long a write can take to reach every window's view of localStorage. A head older than this that
 *  disagrees with the stored copy means the copy was written some other way (put in place before the app
 *  started, an older Cabinet Studio, the browser's tools): the stored copy is the truth then. */
export const SETTLE_MS = 2000;
/** The head to decide against. Pure, so tested in Node. */
export function headOf(rec: Head | undefined, storedToken: string | null, now: number): string | null {
  if (!rec || typeof rec !== 'object') return storedToken;
  if (rec.token === storedToken || now - rec.at < SETTLE_MS) return rec.token;
  return storedToken;
}

let dbp: Promise<IDBDatabase> | null = null;
const db = () => (dbp ??= openDb().catch((e) => { dbp = null; throw e; }));

function tx<T>(run: (s: IDBObjectStore, done: (v: T) => void) => void): Promise<T> {
  return db().then((d) => new Promise<T>((resolve, reject) => {
    const t = d.transaction(STORE, 'readwrite');
    let out: T;
    run(t.objectStore(STORE), (v) => { out = v; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('aborted'));
  }));
}

export const indexedDbRegister: SaveRegister = {
  claim(known, next, fallbackStored) {
    const k = saveToken(known), n = saveToken(next)!;
    return tx<SaveDecision>((s, done) => {
      const get = s.get(KEY);
      get.onsuccess = () => {
        const d = decideSave(headOf(get.result as Head | undefined, saveToken(fallbackStored()), Date.now()), k, n);
        if (d === 'write') s.put({ token: n, at: Date.now() } satisfies Head, KEY);
        done(d);
      };
    });
  },
  force(next) {
    const n = saveToken(next)!;
    return tx<void>((s, done) => { s.put({ token: n, at: Date.now() } satisfies Head, KEY); done(undefined); });
  },
};

export const registerAvailable = () => typeof indexedDB !== 'undefined';
