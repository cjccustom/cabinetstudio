// Consolidation (CS-660, integration): serializing saves where the IndexedDB register isn't available.
// The Web Locks API gives an exclusive lock shared by every window and tab of the origin; the read, compare and
// write of the working copy happen while it is held, and it is held a moment longer so the write reaches the
// other windows before the next one reads. Without Web Locks either (no current browser), saves still run and
// are checked afterwards against the lineage (saveGuard.writeSurvived): a lost race becomes a conflict with the
// work kept, never a silent loss.

const NAME = 'cabinet-studio.save';
/** How long the lock is kept after a write, so the write is visible to the next window that takes it. */
export const HOLD_MS = 40;

type Locks = { request: (name: string, opts: { mode: 'exclusive' }, cb: () => Promise<unknown>) => Promise<unknown> };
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
