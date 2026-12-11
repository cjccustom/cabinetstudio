// W9: node:url for Codex's exchange modules in the browser (they only compare their own URL with argv).
export const pathToFileURL = (p: string) => new URL('file://' + encodeURI(p));
export const fileURLToPath = (u: string | URL) => decodeURI(new URL(String(u)).pathname);
