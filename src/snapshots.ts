// Recovery copies of the design kept on this device: one every ten minutes while it's being changed,
// and one of any design about to be replaced (opening another, restoring an older copy). A dozen at
// most, and never more than about 1.5 million characters together, oldest dropped first; if the device's storage is
// full, older copies make room. They're a safety net under Dropbox's own history, not a substitute.
import type { Project } from './model/types';

export interface Snapshot { at: number; name: string; reason: string; json: string }
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }

export const SNAP_KEY = 'cabinet-studio.snapshots.v1';
const MAX = 12;
const MAX_CHARS = 1_500_000;
/** While working: a copy at most this often. */
export const SNAP_EVERY = 10 * 60 * 1000;

const store = (): KV | null => { try { return localStorage; } catch { return null; } };

export function listSnapshots(kv: KV | null = store()): Snapshot[] {
  if (!kv) return [];
  try { const v = JSON.parse(kv.getItem(SNAP_KEY) ?? '[]') as Snapshot[]; return Array.isArray(v) ? v : []; } catch { return []; }
}

/** Keep a copy. Returns false when even after dropping older ones it couldn't be kept. */
export function takeSnapshot(p: Project, reason: string, kv: KV | null = store(), now = Date.now()): boolean {
  if (!kv) return false;
  const json = JSON.stringify(p);
  let list = listSnapshots(kv);
  if (list[0]?.json === json) return true; // nothing new since the last one
  list = [{ at: now, name: p.name || 'Untitled', reason, json }, ...list];
  // Within the count and size limits, newest kept
  let total = 0;
  list = list.filter((s, i) => { total += s.json.length; return i === 0 || (i < MAX && total <= MAX_CHARS); });
  for (;;) {
    try { kv.setItem(SNAP_KEY, JSON.stringify(list)); return true; }
    catch {
      if (list.length <= 1) return false;
      list = list.slice(0, -1); // storage full: make room by dropping the oldest
    }
  }
}

export function snapshotProject(s: Snapshot): Project { return JSON.parse(s.json) as Project; }

/** Make room for the working copy, which matters more: drop the recovery copies, oldest first, down to the newest. */
export function shrinkSnapshots(kv: KV | null = store()): void {
  if (!kv) return;
  const list = listSnapshots(kv);
  try { kv.setItem(SNAP_KEY, JSON.stringify(list.slice(0, 1))); } catch { try { kv.setItem(SNAP_KEY, '[]'); } catch { /* nothing more to do */ } }
}
