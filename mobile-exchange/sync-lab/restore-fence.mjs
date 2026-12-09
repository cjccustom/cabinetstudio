import { closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { insist } from './protocol.mjs';

// The append-only authority lives outside the SQLite backup directory.
export class RestoreFence {
  constructor(path, databaseFile) {
    mkdirSync(path, {recursive: true, mode: 0o700});
    const info = lstatSync(path);
    insist(info.isDirectory() && (info.mode & 0o077) === 0, 'Use a private authority directory (0700)');
    this.path = path;
    this.database = realpathSync(databaseFile);
    const identity = statSync(this.database, {bigint: true});
    this.identity = [this.database, String(identity.dev), String(identity.ino)];
  }

  latest() {
    const name = readdirSync(this.path).filter(value => /^\d{12}\.epoch$/.test(value)).sort().at(-1);
    return name ? readFileSync(join(this.path, name), 'utf8') : null;
  }

  record(value, suffix) {
    return join(this.path, String(value.epoch).padStart(12, '0') + suffix);
  }

  isSealed(body) {
    if (body === null) return true;
    const value = JSON.parse(body);
    if (!value.database) return true; // M3-D.10 records predate the two-phase authority.
    try { return readFileSync(this.record(value, '.sealed'), 'utf8') === value.id; }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  }

  reserve(previous) {
    insist(this.latest() === previous && this.isSealed(previous), 'Restore checkpoint is stale or conflicting');
    const before = previous === null ? null : JSON.parse(previous);
    const value = {epoch: before === null ? 0 : before.epoch + 1, id: randomUUID(),
      previous: before?.id ?? null, database: this.identity};
    const body = JSON.stringify(value);
    this.write(this.record(value, '.epoch'), body);
    return body;
  }

  repair(saved) {
    const latest = this.latest();
    if (this.isSealed(latest)) {
      insist(saved === latest, 'Backup is stale or conflicts with the restore authority');
      return null;
    }
    const intent = JSON.parse(latest);
    insist(JSON.stringify(intent.database) === JSON.stringify(this.identity),
      'An interrupted authority update can only be recovered from the original database file');
    const before = intent.epoch === 0 ? null :
      readFileSync(this.record({epoch: intent.epoch - 1}, '.epoch'), 'utf8');
    insist(this.isSealed(before) && (before === null ? null : JSON.parse(before).id) === intent.previous &&
      (saved === latest || saved === before), 'Interrupted authority update disagrees with the database');
    return latest;
  }

  seal(body) {
    const value = JSON.parse(body);
    insist(this.latest() === body, 'Cannot seal an outdated restore epoch');
    if (this.isSealed(body)) return;
    try { this.write(this.record(value, '.sealed'), value.id); }
    catch (error) { if (error.code !== 'EEXIST' || !this.isSealed(body)) throw error; }
  }

  write(target, body) {
    const temporary = join(this.path, '.epoch-' + randomUUID());
    writeFileSync(temporary, body, {flag: 'wx', mode: 0o600});
    try {
      const file = openSync(temporary, 'r');
      try { fsyncSync(file); } finally { closeSync(file); }
      linkSync(temporary, target);
      const directory = openSync(this.path, 'r');
      try { fsyncSync(directory); } finally { closeSync(directory); }
    } finally { rmSync(temporary, {force: true}); }
  }
}
