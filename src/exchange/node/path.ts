// W9: node:path (POSIX) for Codex's exchange modules in the browser. Paths name files in the read-only
// in-memory folder (./fs.ts); there is no working directory, so a relative path is taken from "/".
const norm = (p: string) => {
  const out: string[] = [];
  for (const part of p.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop(); else out.push(part);
  }
  return '/' + out.join('/');
};
export function resolve(...parts: string[]): string {
  let p = '';
  for (const part of parts) p = part.startsWith('/') ? part : `${p}/${part}`;
  return norm(p);
}
export const join = (...parts: string[]) => norm(parts.join('/'));
export const dirname = (p: string) => { const n = norm(p); return n.slice(0, n.lastIndexOf('/')) || '/'; };
export const basename = (p: string) => norm(p).split('/').pop() ?? '';
export const isAbsolute = (p: string) => p.startsWith('/');
export function relative(from: string, to: string): string {
  const a = norm(from).split('/').filter(Boolean), b = norm(to).split('/').filter(Boolean);
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
}
export const extname = (p: string) => { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; };
export const sep = '/';
export default { resolve, join, dirname, basename, isAbsolute, relative, extname, sep };
