// Consolidation (CS-660): the check-before-write race between windows. localStorage reads and writes are each
// atomic, but "read, compare, write" is not: two windows in different browser processes can both read the
// copy they know, both decide to write, and the second silently replaces the first. IndexedDB readwrite
// transactions on the same store are serialized across every window and tab of the origin, so the
// compare-and-set of the saved copy's token happens there, and only the window that wins it writes the
// working copy (and its marker, MARK_KEY).
//
// Integration review (CS-660): the register also holds the content of the copy it names, written in the same
// transaction as the decision. The transaction is the commit point; the localStorage copy is a mirror of it.
// Before, a window that stopped between winning the claim and writing localStorage (a crash, a killed tab) left
// the head naming a copy that was never written, and every window was then refused. Now the next window to
// start finds the mirror behind its register and completes the interrupted save (`interruptedSave`).
// Where IndexedDB isn't available, saves are serialized with the Web Locks API and checked afterwards
// (src/model/saveLock.ts).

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

/** The token of the copy last written through the register, when, and (from the integration build) its content. */
export interface Head { token: string; at: number; content?: string }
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

/** The claim's decision. 'same' only when the mirror holds it too: a head already at `next` with the mirror behind
 *  (the very first save, interrupted after the register committed it, leaves no mirror for completeInterrupted to
 *  judge) is written, which only brings the mirror up to the head (RC2). Pure, so tested in Node. */
export function claimDecision(rec: Head | undefined, storedToken: string | null, marker: string | null, known: string | null, next: string): SaveDecision {
  const d = decideSave(headOf(rec, storedToken, marker), known, next);
  return d === 'same' && storedToken !== next ? 'write' : d;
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
        const d = claimDecision(get.result as Head | undefined, saveToken(stored), marker, k, n);
        if (d === 'write') s.put({ token: n, at: Date.now(), content: next } satisfies Head, KEY);
        done(d);
      };
    });
  },
  force(next) {
    return tx<void>((s, done) => {
      if (next == null) s.delete(KEY);
      else s.put({ token: saveToken(next)!, at: Date.now(), content: next } satisfies Head, KEY);
      done(undefined);
    });
  },
};

/** What giving back a claim whose write failed does: only while the head is still that claim (Codex's integration
 *  review: an unconditional reset could erase another window's later claim). Pure, so tested in Node. */
export function giveBack(rec: Head | undefined, claimedToken: string, known: string | null): { put: Head } | 'delete' | 'leave' {
  if (!rec || rec.token !== claimedToken) return 'leave';
  return known == null ? 'delete' : { put: { token: saveToken(known)!, at: Date.now(), content: known } };
}

/** Give back the claim for `claimed` after its write failed, in one transaction, without touching a later claim. */
export const releaseClaim = (claimed: string, known: string | null) => tx<void>((s, done) => {
  const g = s.get(KEY);
  g.onsuccess = () => {
    const a = giveBack(g.result as Head | undefined, saveToken(claimed)!, known);
    if (a === 'delete') s.delete(KEY); else if (a !== 'leave') s.put(a.put, KEY);
    done(undefined);
  };
});

/** The register's record, read without changing it. */
export const readHead = () => tx<Head | undefined>((s, done) => { const g = s.get(KEY); g.onsuccess = () => done(g.result as Head | undefined); });

/**
 * The content of a save the register committed but the localStorage mirror never received, or null. Only when
 * the mirror was last written by the app (its marker agrees with it): a copy written some other way is the truth
 * itself, as in headOf. Pure, so tested in Node.
 */
export function interruptedSave(rec: Head | undefined, stored: string | null, marker: string | null): string | null {
  if (!rec || typeof rec.content !== 'string' || saveToken(rec.content) !== rec.token) return null;
  if (stored == null) return null; // the copy was removed, not left behind: storage cleared, not an interrupted save
  const st = saveToken(stored);
  return rec.token !== st && marker === st ? rec.content : null;
}

export const registerAvailable = () => typeof indexedDB !== 'undefined';

/** Complete an interrupted save inside one register transaction: the head is read, and the mirror written, while no
 *  other window can claim (RC2: a head read outside the transaction could be stale by the time it was mirrored).
 *  `write` is called synchronously with the content to mirror, and may decline (returns false). */
export const completeInterrupted = (write: (content: string) => boolean) => tx<string | null>((s, done) => {
  const g = s.get(KEY);
  g.onsuccess = () => {
    const content = interruptedSave(g.result as Head | undefined, localStorage.getItem(LOCAL_KEY), localStorage.getItem(MARK_KEY));
    done(content != null && write(content) ? content : null);
  };
});
const LOCAL_KEY = 'cabinet-studio.project.v1';
