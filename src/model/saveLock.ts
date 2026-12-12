// Consolidation (CS-660, integration): serializing saves where the IndexedDB register isn't available.
// The Web Locks API gives an exclusive lock shared by every window and tab of the origin; the read, compare and
// write of the working copy happen while it is held, and it is held a moment longer so the write reaches the
// other windows before the next one reads. Without Web Locks or IndexedDB (no current browser), saves fail closed
// (release readiness, RC2): the shared copy is not written at all, and each change is kept as the window's draft.

const NAME = 'cabinet-studio.save';
/** How long the lock is kept after a write, so the write is visible to the next window that takes it. */
export const HOLD_MS = 40;

type Locks = { request: (name: string, opts: { mode: 'exclusive' }, cb: () => Promise<unknown>) => Promise<unknown>; query?: () => Promise<{ held?: { name?: string }[] }> };
const locks = (): Locks | null => (typeof navigator !== 'undefined' && (navigator as unknown as { locks?: Locks }).locks) || null;

export const webLocksAvailable = () => !!locks();

/** Run fn with the save lock held (and for HOLD_MS after, when it wrote); without Web Locks, run it as is. */
export async function underSaveLock<T>(fn: () => { value: T; wrote: boolean }): Promise<{ value: T; locked: boolean }> {
  const l = locks();
  if (!l) return { value: fn().value, locked: false };
  let out!: T;
  await l.request(NAME, { mode: 'exclusive' }, async () => {
    const r = fn();
    out = r.value;
    if (r.wrote) await new Promise((res) => setTimeout(res, HOLD_MS));
  });
  return { value: out, locked: true };
}

/** Each open window holds a lock under its own name for as long as it is open (released when it closes or crashes),
 *  so a starting window can tell a draft whose window is still open from one left behind. */
export const WINDOW_LOCK = 'cabinet-studio.window.';
export function holdWindowLock(id: string): boolean {
  const l = locks();
  if (!l) return false;
  void l.request(WINDOW_LOCK + id, { mode: 'exclusive' }, () => new Promise(() => undefined)).catch(() => undefined);
  return true;
}
/** The ids of the windows open now, or null when the browser can't say (then a heartbeat is used instead). */
export async function openWindows(): Promise<Set<string> | null> {
  const l = locks();
  if (!l?.query) return null;
  try {
    const q = await l.query();
    return new Set((q.held ?? []).map((h) => h.name ?? '').filter((n) => n.startsWith(WINDOW_LOCK)).map((n) => n.slice(WINDOW_LOCK.length)));
  } catch { return null; }
}
