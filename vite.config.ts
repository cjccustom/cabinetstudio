import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

// Which build this is: one manifest for every release of the app (browser artifact and desktop alike).
// It is shown in the File menu and the job's tooltip, embedded in the page as a JSON script element (#cabinet-studio-build) (so a published
// copy can be identified without opening it) and written next to the build as build-manifest.json.
// The channel is set by whoever builds: CS_CHANNEL=development | integration | candidate | production.
const git = (cmd: string, fallback: string) => { try { return execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return fallback; } };
const CHANNELS = ['development', 'integration', 'candidate', 'production'];
const channel = CHANNELS.includes(process.env.CS_CHANNEL ?? '') ? process.env.CS_CHANNEL! : 'development';
const fullCommit = git('rev-parse HEAD', 'unknown');
const commit = fullCommit === 'unknown' ? 'dev' : fullCommit.slice(0, 7);
const built = new Date().toISOString().slice(0, 16).replace('T', ' ');
const manifest = {
  app: 'Cabinet Studio', commit: fullCommit, short: commit, branch: git('rev-parse --abbrev-ref HEAD', 'unknown'), channel,
  built: `${built} UTC`,
  // Uncommitted changes to tracked files: such a build can't be traced to its commit alone
  dirty: git('status --porcelain --untracked-files=no', '') !== '',
};
const buildManifest = (outDir: string): Plugin => ({
  name: 'cabinet-studio-build-manifest',
  // A JSON script element (not a <meta> attribute) so the quotes need no escaping; < is escaped for safety
  transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'application/json', id: 'cabinet-studio-build' }, children: JSON.stringify(manifest).replace(/</g, '\\u003c'), injectTo: 'head' }],
  closeBundle() { mkdirSync(outDir, { recursive: true }); writeFileSync(`${outDir}/build-manifest.json`, JSON.stringify(manifest, null, 2) + '\n'); },
});

// W9: Codex's exchange modules (mobile-exchange) import node:*; in the browser build those names are
// stand-ins: a read-only in-memory folder, SHA-256 and the globals they expect (src/exchange/node).
const shim = (name: string) => fileURLToPath(new URL(`./src/exchange/node/${name}.ts`, import.meta.url));
const nodeShims = { 'node:crypto': shim('crypto'), 'node:fs': shim('fs'), 'node:path': shim('path'), 'node:url': shim('url') };

// `--mode singlefile` inlines everything into one HTML file for the shareable preview.
export default defineConfig(({ mode }) => {
  const outDir = mode === 'singlefile' ? 'dist-preview' : 'dist';
  return {
    plugins: mode === 'singlefile' ? [react(), viteSingleFile(), buildManifest(outDir)] : [react(), buildManifest(outDir)],
    resolve: { alias: nodeShims },
    define: { __BUILD__: JSON.stringify(`${commit} · ${built} UTC`), __BUILD_INFO__: JSON.stringify(manifest) },
    build: { outDir, chunkSizeWarningLimit: 2000 },
  };
});
