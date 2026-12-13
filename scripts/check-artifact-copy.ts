// The artifact's saved copy of the design (src/model/artifactCopy.ts), against an in-memory database that enforces
// the platform's document limit and leases. Fictional designs only.
import { decideStart, HEAD, PIECE_BYTES, readCopy, sha256Hex, splitPieces, writeCopy, type CopyDb } from '../src/model/artifactCopy';
import { sampleProject } from '../src/model/defaults';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => { if (ok) pass++; else { fail++; console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`); } };

const LIMIT = 256 * 1024;
class FakeDb implements CopyDb {
  docs = new Map<string, string>();
  leases = new Map<string, { holder: string; until: number }>();
  failAfter = Infinity;
  writes = 0;
  doc(path: string) {
    return {
      get: async () => { const v = this.docs.get(path); return { exists: v != null, data: () => (v != null ? JSON.parse(v) : undefined) }; },
      set: async (d: Record<string, unknown>) => {
        if (this.writes >= this.failAfter) throw Object.assign(new Error('connection lost'), { code: 'unavailable' });
        const s = JSON.stringify(d);
        if (new TextEncoder().encode(s).length > LIMIT) throw Object.assign(new Error('document over 256 KiB'), { code: 'invalid_argument' });
        this.writes++; this.docs.set(path, s);
      },
      delete: async () => { this.docs.delete(path); },
      acquire: async (o: { holder: string; ttlMs?: number }) => {
        const l = this.leases.get(path), now = Date.now();
        if (l && l.until > now && l.holder !== o.holder) return { acquired: false };
        this.leases.set(path, { holder: o.holder, until: now + (o.ttlMs ?? 30_000) });
        return { acquired: true };
      },
    };
  }
}

const bigDesign = () => {
  const p = sampleProject();
  // A large fictional design: many cabinets, quotes, inch marks and non-ASCII text in notes
  const many = Array.from({ length: 2000 }, (_, i) => ({ ...p.cabinets[i % p.cabinets.length], id: `c${i}`, name: `W${i} “fixture” 1/2″ – ü 🪚` }));
  return JSON.stringify({ ...p, cabinets: many });
};

async function main() {
  // Pieces: each stored document fits, and they join back exactly
  const samples: [string, string][] = [
    ['plain', 'a'.repeat(1_000_000)],
    ['all quotes', '"'.repeat(400_000)],
    ['control characters', '\u0001'.repeat(200_000)],
    ['inch marks and emoji', '1/2″ 🪚 '.repeat(120_000)],
    ['large design', bigDesign()],
    ['empty', ''],
  ];
  for (const [name, text] of samples) {
    const pieces = splitPieces(text);
    const biggest = Math.max(...pieces.map((t) => new TextEncoder().encode(JSON.stringify({ i: 0, text: t })).length));
    check(`pieces of ${name} fit (${pieces.length} pieces, largest ${biggest} bytes)`, biggest <= PIECE_BYTES);
    check(`pieces of ${name} join back exactly`, pieces.join('') === text);
    check(`pieces of ${name} keep surrogate pairs whole`, pieces.every((t) => !/^[\udc00-\udfff]/.test(t) && !/[\ud800-\udbff]$/.test(t)));
  }

  // Round trip, then the next revision replaces it and removes the old pieces
  const db = new FakeDb();
  const v1 = JSON.stringify(sampleProject());
  const w1 = await writeCopy(db, v1, { base: null, device: 'A' });
  check('first save commits', w1.ok);
  const r1 = await readCopy(db);
  check('read back equals what was saved', r1?.text === v1);
  check('the head carries the hash', r1?.head.hash === (await sha256Hex(v1)));
  const big = bigDesign();
  const w2 = await writeCopy(db, big, { base: w1.ok ? w1.head.hash : null, device: 'A' });
  check('a design larger than one document is saved in pieces', w2.ok && w2.head.n > 1, w2.ok ? `${w2.head.n} pieces` : '');
  check('the larger design reads back exactly', (await readCopy(db))?.text === big);
  const parts = [...db.docs.keys()].filter((k) => k.startsWith(`${HEAD}/parts/`));
  check('only the current revision’s pieces remain', w2.ok && parts.length === w2.head.n, `${parts.length} piece documents`);

  // Interrupted save: pieces partly written, head not moved, so the previous revision is still whole
  const before = (await readCopy(db))!;
  db.failAfter = db.writes + 1;
  let threw = false;
  try { await writeCopy(db, big + ' ', { base: before.head.hash, device: 'A' }); } catch { threw = true; }
  db.failAfter = Infinity;
  check('an interrupted save reports failure', threw);
  check('after an interrupted save the previous revision still reads whole', (await readCopy(db))?.text === before.text);

  // A damaged piece is refused, never opened
  const damaged = new FakeDb();
  const wd = await writeCopy(damaged, v1, { base: null, device: 'A' });
  if (wd.ok) { const k = `${HEAD}/parts/${wd.head.rev}-0`; const d = JSON.parse(damaged.docs.get(k)!); d.text = d.text.replace('W1', 'W9'); damaged.docs.set(k, JSON.stringify(d)); }
  let refused = false;
  try { await readCopy(damaged); } catch (e) { refused = (e as Error).message === 'damaged'; }
  check('a copy that doesn’t match its hash is refused', refused);
  const missing = new FakeDb();
  const wm = await writeCopy(missing, v1, { base: null, device: 'A' });
  if (wm.ok) missing.docs.delete(`${HEAD}/parts/${wm.head.rev}-0`);
  refused = false;
  try { await readCopy(missing); } catch (e) { refused = (e as Error).message === 'damaged'; }
  check('a copy with a missing piece is refused', refused);
  check('no saved copy reads as none', (await readCopy(new FakeDb())) === null);

  // Two devices: the second, still on the old revision, is refused rather than saving over the first
  const shared = new FakeDb();
  const s0 = await writeCopy(shared, v1, { base: null, device: 'A' });
  const h0 = s0.ok ? s0.head.hash : '';
  const a = await writeCopy(shared, v1.replace('"W1"', '"W1 from A"'), { base: h0, device: 'A' });
  shared.leases.clear();
  const b = await writeCopy(shared, v1.replace('"W1"', '"W1 from B"'), { base: h0, device: 'B' });
  check('device A saves on the revision it saw', a.ok);
  check('device B, on an older revision, is refused (conflict)', !b.ok && b.why === 'conflict');
  check('device A’s version stands', (await readCopy(shared))?.text.includes('W1 from A') === true);
  const forced = await writeCopy(shared, v1.replace('"W1"', '"W1 from B"'), { base: h0, device: 'B', force: true });
  check('choosing device B’s version saves it over A’s', forced.ok && (await readCopy(shared))?.text.includes('W1 from B') === true);
  shared.leases.clear();
  check('saving the same text again writes nothing new', await (async () => { const n = shared.writes; const r = await writeCopy(shared, (await readCopy(shared))!.text, { base: null, device: 'C' }); return r.ok && shared.writes === n; })());

  // Leases: a save while another device holds the lease waits (busy), never interleaves
  const leased = new FakeDb();
  await leased.doc('workcopy/lock').acquire({ holder: 'other', ttlMs: 30_000 });
  const busy = await writeCopy(leased, v1, { base: null, device: 'A' });
  check('a save while another device is saving waits', !busy.ok && busy.why === 'busy');
  check('…and writes nothing', leased.writes === 0);

  // Start-up decisions
  const head = { rev: 'r', n: 1, hash: 'H', len: 1, at: 1, prev: null, device: 'x' };
  const cases: [string, Parameters<typeof decideStart>[0], string][] = [
    ['nothing saved yet: upload this device’s', { localHash: 'L', base: null, head: null }, 'upload'],
    ['Safari cleared this device: restore', { localHash: null, base: null, head }, 'restore'],
    ['a new device: restore', { localHash: null, base: 'H', head }, 'restore'],
    ['already the same', { localHash: 'H', base: 'H', head }, 'same'],
    ['this device continued from the saved copy: upload', { localHash: 'L', base: 'H', head }, 'upload'],
    ['another device saved since, nothing new here: adopt', { localHash: 'B', base: 'B', head }, 'adopt'],
    ['both changed since they agreed: ask', { localHash: 'L', base: 'B', head }, 'diverged'],
    ['never agreed and different: ask', { localHash: 'L', base: null, head }, 'diverged'],
  ];
  for (const [name, input, want] of cases) check(`start: ${name}`, decideStart(input) === want, decideStart(input));

  console.log(`${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}
void main();
