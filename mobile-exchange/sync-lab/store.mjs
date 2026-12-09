import { closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { insist } from './protocol.mjs';

const schema = `
  CREATE TABLE IF NOT EXISTS config (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS accounts (org TEXT, actor TEXT, PRIMARY KEY (org, actor)) STRICT;
  CREATE TABLE IF NOT EXISTS projects (
    scope TEXT PRIMARY KEY, generation INTEGER NOT NULL DEFAULT 0, head TEXT
  ) STRICT;
  CREATE TABLE IF NOT EXISTS members (
    scope TEXT REFERENCES projects(scope), actor TEXT, role TEXT NOT NULL,
    PRIMARY KEY (scope, actor)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS devices (
    device TEXT PRIMARY KEY, org TEXT NOT NULL, actor TEXT NOT NULL,
    spki BLOB NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, org TEXT NOT NULL, actor TEXT NOT NULL,
    device TEXT REFERENCES devices(device), expires INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS challenges (
    nonce TEXT PRIMARY KEY, token TEXT NOT NULL REFERENCES sessions(token) ON DELETE CASCADE,
    bytes BLOB NOT NULL, expires INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY, scope TEXT NOT NULL REFERENCES projects(scope),
    actor TEXT NOT NULL, device TEXT NOT NULL REFERENCES devices(device), descriptor TEXT NOT NULL,
    size INTEGER NOT NULL, offset INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL,
    sealed INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS chunks (
    upload TEXT REFERENCES uploads(id) ON DELETE CASCADE, offset INTEGER, bytes BLOB NOT NULL,
    PRIMARY KEY (upload, offset)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS candidates (
    id TEXT PRIMARY KEY REFERENCES uploads(id), scope TEXT NOT NULL REFERENCES projects(scope),
    actor TEXT NOT NULL, package TEXT NOT NULL, direction TEXT NOT NULL,
    descriptor TEXT NOT NULL, manifest TEXT NOT NULL, submitted TEXT NOT NULL, approved TEXT,
    sequence INTEGER, UNIQUE (scope, package), UNIQUE (scope, sequence)
  ) STRICT;
`;

export class LabStore {
  constructor(root) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const info = lstatSync(root);
    insist(info.isDirectory() && (info.mode & 0o077) === 0, 'Use a private lab directory (0700)');
    const file = join(root, 'sync.sqlite');
    try { closeSync(openSync(file, 'wx', 0o600)); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    insist(lstatSync(file).isFile(), 'Expected a regular SQLite file');
    this.db = new DatabaseSync(file);
    try {
      this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
      this.transaction(() => {
        const version = this.get('PRAGMA user_version').user_version;
        insist(version >= 0 && version <= 3, 'Unsupported sync lab schema');
        this.db.exec(schema);
        if (version < 2) this.db.exec(`
          ALTER TABLE devices ADD COLUMN purpose TEXT NOT NULL DEFAULT 'legacy';
          ALTER TABLE devices ADD COLUMN refresh TEXT;
          ALTER TABLE devices ADD COLUMN refresh_expires INTEGER;
          CREATE UNIQUE INDEX device_refresh ON devices(refresh);
          ALTER TABLE sessions ADD COLUMN purpose TEXT NOT NULL DEFAULT 'legacy';
          ALTER TABLE candidates ADD COLUMN terminal TEXT;
          ALTER TABLE candidates ADD COLUMN discard_after INTEGER;
          PRAGMA user_version=2;
        `);
        if (version < 3) this.db.exec(`
          ALTER TABLE candidates ADD COLUMN forget_after INTEGER;
          PRAGMA user_version=3;
        `);
      });
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close() { this.db.close(); }
  get(query, ...args) { return this.db.prepare(query).get(...args); }
  all(query, ...args) { return this.db.prepare(query).all(...args); }
  run(query, ...args) { return this.db.prepare(query).run(...args); }
  chunks(id) { return this.db.prepare('SELECT bytes FROM chunks WHERE upload=? ORDER BY offset').iterate(id); }

  backup(target) {
    const file = resolve(target);
    const work = join(dirname(file), '.backup-' + randomUUID());
    closeSync(openSync(work, 'wx', 0o600));
    try {
      this.run('VACUUM INTO ?', work);
      const copy = new DatabaseSync(work, {readOnly: true});
      try {
        insist(copy.prepare('PRAGMA integrity_check').get()?.integrity_check === 'ok' &&
          copy.prepare('PRAGMA foreign_key_check').all().length === 0, 'Backup verification failed');
      } finally { copy.close(); }
      const fd = openSync(work, 'r');
      try { fsyncSync(fd); } finally { closeSync(fd); }
      linkSync(work, file);
      const directory = openSync(dirname(file), 'r');
      try { fsyncSync(directory); } finally { closeSync(directory); }
    } finally { rmSync(work, {force: true}); }
  }

  transaction(perform) {
    this.db.exec('BEGIN IMMEDIATE');
    let result;
    try {
      if (this.before) this.before();
      result = perform();
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    if (this.after) this.after();
    return result;
  }
}
