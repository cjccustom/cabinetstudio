import { closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { insist } from './protocol.mjs';

// This authority directory is deliberately outside the SQLite backup/restore directory.
export class RestoreFence {
  constructor(path) {
    mkdirSync(path, {recursive: true, mode: 0o700});
    const info = lstatSync(path);
    insist(info.isDirectory() && (info.mode & 0o077) === 0, 'Use a private authority directory (0700)');
    this.path = path;
  }

  current() {
    const name = readdirSync(this.path).filter(value => /^\d{12}\.epoch$/.test(value)).sort().at(-1);
    return name ? readFileSync(join(this.path, name), 'utf8') : null;
  }

  advance(previous) {
    insist(this.current() === previous, 'Restore checkpoint is stale or conflicting');
    const value = {epoch: previous === null ? 0 : JSON.parse(previous).epoch + 1, id: randomUUID()};
    const body = JSON.stringify(value);
    const temporary = join(this.path, '.epoch-' + randomUUID());
    const target = join(this.path, String(value.epoch).padStart(12, '0') + '.epoch');
    writeFileSync(temporary, body, {flag: 'wx', mode: 0o600});
    try {
      const file = openSync(temporary, 'r');
      try { fsyncSync(file); } finally { closeSync(file); }
      linkSync(temporary, target); // Two divergent copies cannot both reserve an epoch.
      const directory = openSync(this.path, 'r');
      try { fsyncSync(directory); } finally { closeSync(directory); }
    } finally { rmSync(temporary, {force: true}); }
    return body;
  }
}
