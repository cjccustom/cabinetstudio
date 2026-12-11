// W9: node:fs for Codex's exchange modules in the browser: a read-only folder held in memory.
//
// The desktop app runs in a browser (Vite build, file:// or https): it has no Node process and no direct
// file system. Codex's modules read packages through node:fs; here they read the files the user picked
// (an exchange workspace folder, or one package) from memory instead. Everything that would change the
// archive (approving a return, writing the identity registry, issuing) throws: those writes happen only in
// Cabinet Studio Exchange on the Mac, which runs the same modules under Node (owner decision 3, W9).
import { dirname, resolve } from './path';

export const READ_ONLY = 'The exchange archive is read-only here. Approving, issuing and changing room locations happen in Cabinet Studio Exchange on the Mac.';

const files = new Map<string, Uint8Array>();
const dirs = new Set<string>(['/']);
const open = new Map<number, string>();
let nextFd = 3;

/** Replace the in-memory folder with these files (absolute paths). */
export function mount(entries: { path: string; bytes: Uint8Array }[]): void {
  files.clear(); dirs.clear(); dirs.add('/'); open.clear();
  for (const e of entries) {
    const p = resolve(e.path);
    files.set(p, e.bytes);
    for (let d = dirname(p); !dirs.has(d); d = dirname(d)) dirs.add(d);
  }
}
/** Add one more file (a return picked on its own) without dropping the folder. */
export function add(path: string, bytes: Uint8Array): void {
  const p = resolve(path);
  files.set(p, bytes);
  for (let d = dirname(p); !dirs.has(d); d = dirname(d)) dirs.add(d);
}

const err = (code: string, message: string) => Object.assign(new Error(message), { code });
const need = (p: string) => { const b = files.get(resolve(p)); if (!b) throw err('ENOENT', `No such file: ${p}`); return b; };
const stat = (p: string) => {
  const r = resolve(p);
  if (files.has(r)) return { size: files.get(r)!.length, isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false };
  if (dirs.has(r)) return { size: 0, isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false };
  throw err('ENOENT', `No such file or folder: ${p}`);
};

export const constants = { COPYFILE_EXCL: 1, O_RDONLY: 0 };
export const existsSync = (p: string) => { const r = resolve(p); return files.has(r) || dirs.has(r); };
export const lstatSync = stat;
export const statSync = stat;
export const realpathSync = (p: string) => { stat(p); return resolve(p); };
export function readdirSync(p: string): string[] {
  const r = resolve(p);
  if (!dirs.has(r)) throw err('ENOENT', `No such folder: ${p}`);
  const prefix = r === '/' ? '/' : r + '/';
  const names = new Set<string>();
  for (const k of [...files.keys(), ...dirs]) if (k !== r && k.startsWith(prefix)) names.add(k.slice(prefix.length).split('/')[0]);
  return [...names].sort();
}
export function readFileSync(p: string, enc?: string | { encoding?: string }) {
  const b = need(p);
  const e = typeof enc === 'string' ? enc : enc?.encoding;
  return e ? new TextDecoder().decode(b) : (globalThis as unknown as { Buffer: { from(x: Uint8Array): Uint8Array } }).Buffer.from(b);
}
export function openSync(p: string, flags: string | number = 'r'): number {
  if (flags !== 'r' && flags !== 0) throw err('EROFS', READ_ONLY);
  need(p);
  const fd = nextFd++; open.set(fd, resolve(p)); return fd;
}
export function fstatSync(fd: number) { const p = open.get(fd); if (!p) throw err('EBADF', 'Bad file handle'); return stat(p); }
export function readSync(fd: number, buffer: Uint8Array, offset: number, length: number, position: number | null): number {
  const p = open.get(fd); if (!p) throw err('EBADF', 'Bad file handle');
  const b = files.get(p)!;
  const from = position ?? 0;
  const chunk = b.subarray(from, Math.min(b.length, from + length));
  buffer.set(chunk, offset);
  return chunk.length;
}
export const closeSync = (fd: number) => { open.delete(fd); };

// Codex's commands take a lock by creating a folder and remove it when done (adapter.mjs withLock). That
// folder lives only in this in-memory view, so read-only commands (catalog, review) run exactly as on the Mac.
export function mkdirSync(p: string, opts?: { recursive?: boolean }): void {
  const r = resolve(p);
  if (files.has(r)) throw err('EEXIST', `A file is in the way: ${p}`);
  if (dirs.has(r)) { if (opts?.recursive) return; throw err('EEXIST', `Already exists: ${p}`); }
  if (!opts?.recursive && !dirs.has(dirname(r))) throw err('ENOENT', `No such folder: ${dirname(r)}`);
  for (let d = r; !dirs.has(d); d = dirname(d)) dirs.add(d);
}
export function rmdirSync(p: string): void {
  const r = resolve(p);
  if (!dirs.has(r)) throw err('ENOENT', `No such folder: ${p}`);
  if (readdirSync(r).length) throw err('ENOTEMPTY', `Folder not empty: ${p}`);
  dirs.delete(r);
}

const readOnly = () => { throw err('EROFS', READ_ONLY); };
export const writeFileSync = readOnly, writeSync = readOnly, renameSync = readOnly, rmSync = readOnly,
  unlinkSync = readOnly, linkSync = readOnly, copyFileSync = readOnly, cpSync = readOnly;
