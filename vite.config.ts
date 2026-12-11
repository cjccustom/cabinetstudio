import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Which build this is, shown in the header: the commit and the day it was built
const commit = (() => { try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'dev'; } })();
const built = new Date().toISOString().slice(0, 16).replace('T', ' ');

// W9: Codex's exchange modules (vendor/mobile-exchange) import node:*; in the browser build those names are
// stand-ins: a read-only in-memory folder, SHA-256 and the globals they expect (src/exchange/node).
const shim = (name: string) => fileURLToPath(new URL(`./src/exchange/node/${name}.ts`, import.meta.url));
const nodeShims = { 'node:crypto': shim('crypto'), 'node:fs': shim('fs'), 'node:path': shim('path'), 'node:url': shim('url') };

// `--mode singlefile` inlines everything into one HTML file for the shareable preview.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'singlefile' ? [react(), viteSingleFile()] : [react()],
  resolve: { alias: nodeShims },
  define: { __BUILD__: JSON.stringify(`${commit} · ${built} UTC`) },
  build: { outDir: mode === 'singlefile' ? 'dist-preview' : 'dist', chunkSizeWarningLimit: 2000 },
}));
