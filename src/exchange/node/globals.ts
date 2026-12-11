// W9: the globals Codex's exchange modules expect from Node (Buffer, process), for the browser build only.
// Imported first by the node:crypto stand-in, which adapter.mjs imports before it runs any code of its own.
import { Buffer } from 'buffer';

const g = globalThis as unknown as { Buffer?: unknown; process?: { argv?: string[]; env?: Record<string, string> } };
if (!g.Buffer) g.Buffer = Buffer;
// adapter.mjs and workspace.mjs check process.argv to decide whether they were run as a command: here, never
if (!g.process) g.process = { argv: [], env: {} };
else { g.process.argv ??= []; g.process.env ??= {}; }
