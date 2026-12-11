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
  /** Make next the head unconditionally (an explicit "keep this window's"). */
  force(next: string): Promise<void>;
}
