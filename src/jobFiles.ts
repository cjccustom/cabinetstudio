// Saving a job's files into its Dropbox folder, in order of what matters most: the design first (the
// one file the job can't be rebuilt without), then the client sheet, then the quote and orders. If the
// design file changed in Dropbox since this copy last read or wrote it (saved from another device),
// nothing is written until that's been okayed. When a later file fails, the ones before it stay saved
// and the result says exactly which.
import type { Project } from './model/types';

export interface JobFile { name: string; content: () => string }
export interface SaveDeps {
  write: (folder: string, name: string, content: string) => Promise<void>;
  rev: (path: string) => Promise<string | null>;
}
export class SaveConflict extends Error {
  constructor(public remoteRev: string) { super('The design in Dropbox was saved from somewhere else since this copy was opened.'); }
}
export interface SaveResult { saved: string[]; failed?: { name: string; error: string }; rev: string | null }

/**
 * Write the files in order. The first must be the design. `force` saves over a design changed
 * elsewhere (after asking). Throws SaveConflict before writing anything, or the design's own error if
 * the design couldn't be written; a later file's failure comes back in `failed`.
 */
export async function saveJobFiles(p: Project, files: JobFile[], deps: SaveDeps, force = false): Promise<SaveResult> {
  const folder = p.dropbox!.path;
  const design = files[0];
  const known = p.dropbox!.rev;
  if (!force && known) {
    const there = await deps.rev(`${folder}/${design.name}`);
    if (there && there !== known) throw new SaveConflict(there);
  }
  await deps.write(folder, design.name, design.content());
  const saved = [design.name];
  let rev: string | null = null;
  try { rev = await deps.rev(`${folder}/${design.name}`); } catch { rev = null; }
  for (const f of files.slice(1)) {
    try { await deps.write(folder, f.name, f.content()); saved.push(f.name); }
    catch (e) { return { saved, failed: { name: f.name, error: (e as Error).message }, rev }; }
  }
  return { saved, rev };
}
