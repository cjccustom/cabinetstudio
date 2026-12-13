// The open design's durable copy, kept in the artifact's own database (RC3 Safari save loss).
//
// Why: inside the artifact frame Cabinet Studio is a cross-site iframe. Safari partitions a third-party frame's
// storage and keeps it only for the browsing session, so localStorage and IndexedDB survive a reload but are gone
// after Safari quits. The artifact's database is server-side and survives that, so the working design is also
// written there, and read back at start when this device's copy is missing.
//
// Layout (one working design per artifact, like the device copy):
//   workcopy/head                 { rev, n, hash, len, at, prev, device }   the committed revision
//   workcopy/head/parts/<rev>-<i> { i, text }                               its JSON text in pieces (256 KiB per document)
//   workcopy/lock                 a short lease, so two devices never write a head at once
// A revision's pieces are written first and its head last, so a reader sees either the previous revision whole or
// the new one whole. A head whose pieces don't hash to its hash is refused, never loaded.

/** The part of the artifact database this needs (the runtime's `db`, or a test double). */
export interface CopyDb {
  doc(path: string): {
    get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
    set(d: Record<string, unknown>): Promise<void>;
    delete(): Promise<void>;
    acquire?(o: { holder: string; ttlMs?: number }): Promise<{ acquired: boolean; expiresAt?: string }>;
  };
}

export interface CopyHead { rev: string; n: number; hash: string; len: number; at: number; prev: string | null; device: string }

export const HEAD = 'workcopy/head';
const LOCK = 'workcopy/lock';
/** Long enough for a large design's pieces on a slow link, short enough that a closed window doesn't hold saving up. */
const LEASE_MS = 10_000;
const part = (rev: string, i: number) => `${HEAD}/parts/${rev}-${i}`;
/** Each piece's document stays well under the database's 256 KiB, counted as the stored JSON (escapes included). */
export const PIECE_BYTES = 180_000;

const enc = new TextEncoder();
const storedBytes = (text: string) => enc.encode(JSON.stringify({ i: 0, text })).length;

/** Split text into pieces whose stored documents each fit within maxBytes. Never splits a surrogate pair. */
export function splitPieces(text: string, maxBytes = PIECE_BYTES): string[] {
  const out: string[] = [];
  let at = 0;
  const fits = (end: number) => storedBytes(text.slice(at, end)) <= maxBytes;
  while (at < text.length) {
    // A length that always fits (every character escaped to six bytes), doubled while it still fits...
    let lo = Math.min(text.length, at + Math.max(1, Math.floor((maxBytes - 64) / 6)));
    let hi = lo;
    while (lo < text.length) {
      const next = Math.min(text.length, at + (lo - at) * 2);
      if (!fits(next)) { hi = next; break; }
      lo = hi = next;
    }
    // ...then the longest that fits, between the last length that fit and the first that didn't
    let b = hi - 1;
    while (lo < b) { const m = Math.ceil((lo + b) / 2); if (fits(m)) lo = m; else b = m - 1; }
    let end = lo;
    const c = text.charCodeAt(end - 1);
    if (end < text.length && end - at > 1 && c >= 0xd800 && c <= 0xdbff) end--; // keep a surrogate pair together
    out.push(text.slice(at, end));
    at = end;
  }
  return out.length ? out : [''];
}

export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const asHead = (d: Record<string, unknown> | undefined): CopyHead | null =>
  d && typeof d.rev === 'string' && typeof d.hash === 'string' && Number.isInteger(d.n) && (d.n as number) > 0
    ? { rev: d.rev, n: d.n as number, hash: d.hash, len: Number(d.len) || 0, at: Number(d.at) || 0, prev: typeof d.prev === 'string' ? d.prev : null, device: String(d.device ?? '') }
    : null;

export async function readHead(db: CopyDb): Promise<CopyHead | null> {
  const s = await db.doc(HEAD).get();
  return s.exists ? asHead(s.data()) : null;
}

/** The committed copy, verified against its hash; null when there is none. Throws 'damaged' when it doesn't verify. */
export async function readCopy(db: CopyDb): Promise<{ head: CopyHead; text: string } | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const head = await readHead(db);
    if (!head) return null;
    const pieces: string[] = [];
    let missing = false;
    for (let i = 0; i < head.n; i++) {
      const s = await db.doc(part(head.rev, i)).get();
      const t = s.exists ? s.data()?.text : undefined;
      if (typeof t !== 'string') { missing = true; break; }
      pieces.push(t);
    }
    if (!missing) {
      const text = pieces.join('');
      if (text.length === head.len && (await sha256Hex(text)) === head.hash) return { head, text };
    }
    // A writer may have replaced the revision between the head and its pieces: read once more before refusing
  }
  throw new Error('damaged');
}

export type WriteResult = { ok: true; head: CopyHead } | { ok: false; why: 'conflict'; head: CopyHead } | { ok: false; why: 'busy' };

/**
 * Commit text as the new revision, if the committed one is still `base` (the revision this device last saw).
 * `force` writes over a different committed revision (the person chose this device's version).
 */
export async function writeCopy(db: CopyDb, text: string, opts: { base: string | null; device: string; force?: boolean }): Promise<WriteResult> {
  const hash = await sha256Hex(text);
  const seen = await readHead(db);
  if (seen && seen.hash === hash) return { ok: true, head: seen }; // already the saved copy: no lease, no write
  if (seen && seen.hash !== opts.base && !opts.force) return { ok: false, why: 'conflict', head: seen };
  const lock = db.doc(LOCK);
  const lease = async () => !lock.acquire || (await lock.acquire({ holder: opts.device, ttlMs: LEASE_MS })).acquired;
  if (!(await lease())) return { ok: false, why: 'busy' };
  const current = await readHead(db); // again, now that no other device is between its check and its head
  if (current && current.hash === hash) return { ok: true, head: current };
  if (current && current.hash !== opts.base && !opts.force) return { ok: false, why: 'conflict', head: current };
  const rev = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const pieces = splitPieces(text);
  const drop = async (r: string, n: number) => { for (let i = 0; i < n; i++) await db.doc(part(r, i)).delete().catch(() => undefined); };
  for (let i = 0; i < pieces.length; i++) await db.doc(part(rev, i)).set({ i, text: pieces[i] });
  // Renew the lease before moving the head: if it lapsed and another device took it, this revision is abandoned
  if (!(await lease())) { await drop(rev, pieces.length); return { ok: false, why: 'busy' }; }
  const head: CopyHead = { rev, n: pieces.length, hash, len: text.length, at: Date.now(), prev: current?.hash ?? null, device: opts.device };
  await db.doc(HEAD).set({ ...head });
  const after = await readHead(db);
  if (!after || after.rev !== rev) { await drop(rev, pieces.length); return after ? { ok: false, why: 'conflict', head: after } : { ok: false, why: 'busy' }; }
  // The previous revision's pieces are no longer reachable: remove them (best effort)
  if (current) await drop(current.rev, current.n);
  return { ok: true, head };
}

/**
 * What to do at start, from this device's copy and the committed one.
 * - `restore`: this device has no copy (Safari cleared it, or a new device): open the committed copy.
 * - `upload`: nothing committed yet, or this device continued from the committed revision: commit this device's.
 * - `adopt`: this device made nothing new since the committed revision it last saw, and another device has saved
 *   since: open the committed copy (this device's is kept as a recovery copy).
 * - `same`: they match.
 * - `diverged`: both changed since they last agreed: keep both, and ask.
 */
export type StartDecision = 'restore' | 'upload' | 'adopt' | 'same' | 'diverged';
export function decideStart(o: { localHash: string | null; base: string | null; head: CopyHead | null }): StartDecision {
  const { localHash, base, head } = o;
  if (!head) return 'upload';
  if (!localHash) return 'restore';
  if (localHash === head.hash) return 'same';
  if (base === head.hash) return 'upload';
  if (base && localHash === base) return 'adopt';
  return 'diverged';
}
