// Consolidation (CS-660): the check-before-write race between windows. localStorage reads and writes are each
// atomic, but "read, compare, write" is not: two windows in different browser processes can both read the
// copy they know, both decide to write, and the second silently replaces the first. IndexedDB readwrite
// transactions on the same store are serialized across every window and tab of the origin, so the
// compare-and-set of the saved copy's token happens there, and only the window that wins it writes the
// working copy (and its marker, MARK_KEY). Where IndexedDB isn't available (some private windows), the synchronous localStorage check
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
/** The token of the copy the app last wrote, kept beside it in localStorage. Every write by the app sets
 *  both; a copy written some other way (put in place before the app started, an older Cabinet Studio, the
 *  browser's tools, storage cleared) leaves the marker disagreeing with the copy. */
export const MARK_KEY = 'cabinet-studio.project.token';
/**
 * The head to decide against. While the stored copy and its marker agree, the app wrote it, and the
 * register's head (which can be ahead of this window's view of localStorage) is the truth. When they
 * disagree, the copy was written another way and is the truth itself. Pure, so tested in Node.
 */
export function headOf(rec: Head | undefined, storedToken: string | null, marker: string | null): string | null {
  if (!rec || typeof rec !== 'object' || storedToken !== marker) return storedToken;
  return rec.token;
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
  claim(known, next, read) {
    const k = saveToken(known), n = saveToken(next)!;
    return tx<SaveDecision>((s, done) => {
      const get = s.get(KEY);
      get.onsuccess = () => {
        const { stored, marker } = read();
        const d = decideSave(headOf(get.result as Head | undefined, saveToken(stored), marker), k, n);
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
