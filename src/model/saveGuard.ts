// W9 stage 6: a window never saves over a newer copy saved by another window or tab. Every window shares the
// one working copy on this device; each remembers the copy it last read or wrote ("known"). A save goes ahead
// only while the stored copy is still that one (or is already identical to what would be written). Otherwise
// the save is refused and the person chooses: take the other window's copy (this window's is kept as a
// recovery snapshot first) or keep this window's (an explicit overwrite). Pure, so it is tested in Node.

export type SaveDecision = 'write' | 'same' | 'conflict';

/** stored: what is on the device now; known: what this window last read or wrote; next: what it would write. */
export function decideSave(stored: string | null, known: string | null, next: string): SaveDecision {
  if (stored === next) return 'same';
  if (stored === known) return 'write';
  return 'conflict';
}

/** A short fingerprint of a saved copy (53-bit FNV-style hash plus length), compared instead of the whole text. */
export function saveToken(text: string | null): string | null {
  if (text == null) return null;
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822507) + (h1 >>> 7);
  }
  return `${text.length.toString(36)}-${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`;
}

/** Where the decision is made atomically. `head` is the token of the copy last written by any window. */
export interface SaveRegister {
  /** Compare-and-set in one serialized step: decides with decideSave on tokens and, on 'write', records next as the head. */
  claim(known: string | null, next: string, read: () => { stored: string | null; marker: string | null }): Promise<SaveDecision>;
  /** Make next the head unconditionally (an explicit "keep this window's", or giving a claim back; null clears it). */
  force(next: string | null): Promise<void>;
}

// Consolidation (CS-660, integration): where no atomic register is available, every app write also records its
// lineage: the tokens of the copies it descends from, newest first, as this window saw them. A short while after
// writing, the window checks that its copy is still there or is an ancestor of what is there now. If neither, a
// window that never saw this one's copy wrote over it (the simultaneous-save race), and the work is kept aside
// and the choice offered, as for any other conflict. Nothing is lost silently.
export const LINEAGE_MAX = 24;

/** The lineage to record with next: next's token, then the chain of the copy it replaced, when that chain describes it. */
export function nextLineage(seen: string[] | null, knownToken: string | null, nextToken: string): string[] {
  const base = seen && seen.length && seen[0] === knownToken ? seen : knownToken ? [knownToken] : [];
  return [nextToken, ...base.filter((t) => t !== nextToken)].slice(0, LINEAGE_MAX);
}

/** Whether a copy written as `mine` survived: it is what's stored, or what's stored descends from it. */
export function writeSurvived(storedToken: string | null, lineage: string[] | null, mine: string): boolean {
  if (storedToken === mine) return true;
  return !!lineage && lineage[0] === storedToken && lineage.includes(mine);
}

// Release readiness (RC2): saves fail closed. A window writes the shared working copy only while the save is
// coordinated (the IndexedDB register, or the Web Locks API). Each change is first kept as this window's draft,
// under its own key, recording the copies it builds on (`bases`: the copy this window knows, and a save of its
// own still being decided). Without coordination the draft is all that is
// written: the shared copy stays the last good one. When a window stops before its draft was saved (closed,
// crashed, or never able to save), the next window to start decides what the draft becomes.
export interface Draft { key: string; at: number; bases?: (string | null)[]; token: string }
export type DraftFate = 'live' | 'drop' | 'adopt' | 'snapshot';
/**
 * live: its window is still open, so it is left alone. drop: the shared copy already holds it or descends from it.
 * adopt: built on the stored copy, so continuing it loses nothing (the newest such draft only).
 * snapshot: anything else, kept as a recovery copy. A draft from before RC2 (no bases) is never adopted.
 */
export function draftFates(drafts: Draft[], storedToken: string | null, lineage: string[] | null, live: (key: string) => boolean): Map<string, DraftFate> {
  const out = new Map<string, DraftFate>();
  let best: Draft | null = null;
  for (const d of drafts) {
    if (live(d.key)) { out.set(d.key, 'live'); continue; }
    if (writeSurvived(storedToken, lineage, d.token)) { out.set(d.key, 'drop'); continue; }
    out.set(d.key, 'snapshot');
    if (Array.isArray(d.bases) && d.bases.includes(storedToken) && (!best || d.at > best.at)) best = d;
  }
  if (best) out.set(best.key, 'adopt');
  return out;
}
