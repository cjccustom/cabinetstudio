// W9 (stages 1-3): the exchange port, identity binding and consultation review, on synthetic workspaces.
//
// Built with the same node:* stand-ins as the browser app (package.json passes esbuild the aliases), so the
// port runs here exactly as it does in the app. The reference is Codex's own code under real Node:
// scripts/exchange/make-workspace.mjs makes the workspaces with workspace.mjs and records what Node saw.
// This file reads real files only through `fs`/`crypto` (no `node:` prefix), which the aliases leave alone.
// It is started without a script path (node -e import(...)): bundled into one file, Codex's modules would
// otherwise take the bundle for themselves run as a command and run their command-line entry points.
import { execFileSync } from 'child_process';
import { readFileSync, readdirSync, statSync } from 'fs';
import { createHash as nodeHash, randomBytes } from 'crypto';
import { join, relative, resolve } from 'path';
import { createHash } from '../src/exchange/node/crypto';
import { READ_ONLY } from '../src/exchange/node/fs';
import { openWorkspace, previewReturn, type ExchangeFile } from '../src/exchange/port';
import { workspace } from '../vendor/mobile-exchange/desktop/workspace.mjs';
import { bindRoom, checkBinding, currentLocation, refreshNames, suggestLocation, unbindRoom, type Registry } from '../src/model/exchange';
import { addRoom, roomTabs, switchRoom } from '../src/model/rooms';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { buildOutline } from '../src/model/outline';
import { privateFields } from '../src/model/presentation';
import { priceQuote } from '../src/model/quote';
import type { Project } from '../src/model/types';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? ` (${detail})` : ''}`); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const attempt = <T>(f: () => T): { ok: true; value: T } | { ok: false; error: string } => { try { return { ok: true, value: f() }; } catch (e) { return { ok: false, error: (e as Error).message }; } };

// 1. The vendored modules are Codex's, unchanged
{
  const prov = JSON.parse(readFileSync('vendor/mobile-exchange/PROVENANCE.json', 'utf8')) as { commit: string; files: Record<string, string> };
  const drift = Object.entries(prov.files).filter(([f, h]) => nodeHash('sha256').update(readFileSync(join('vendor/mobile-exchange', f))).digest('hex') !== h);
  check(`vendored exchange modules match Codex's ${prov.commit} (${Object.keys(prov.files).length} files, by SHA-256)`, !drift.length, drift.map(([f]) => f).join(', '));
  let upstream = 'not checked (commit not fetched here)';
  try {
    const same = Object.keys(prov.files).every((f) => nodeHash('sha256').update(execFileSync('git', ['show', `${prov.commit}:mobile-exchange/${f}`], { maxBuffer: 1 << 26 })).digest('hex') === prov.files[f]);
    upstream = same ? 'same' : 'different';
  } catch { /* the commit isn't in this clone */ }
  check(`…and match the commit itself in git: ${upstream}`, upstream !== 'different');
}

// 2. The browser's SHA-256 gives Node's digests (sizes around the block edges, and a large file in pieces)
{
  const sizes = [0, 1, 55, 56, 63, 64, 65, 119, 120, 127, 128, 1000, 65537];
  const bad = sizes.filter((n) => { const b = randomBytes(n); return createHash('sha256').update(b).digest('hex') !== nodeHash('sha256').update(b).digest('hex'); });
  const big = randomBytes(3 * 1024 * 1024 + 7);
  const h = createHash('sha256'); for (let i = 0; i < big.length; i += 256 * 1024 + 3) h.update(big.subarray(i, i + 256 * 1024 + 3));
  check(`browser SHA-256 equals Node's for ${sizes.length} sizes and a 3 MB file read in pieces`, !bad.length && h.digest('hex') === nodeHash('sha256').update(big).digest('hex'), bad.join(','));
}

// 3. A synthetic workspace, made on "the Mac" (Codex's workspace.mjs under Node)
const out = resolve('node_modules/.cache/exchange-fixture');
execFileSync(process.execPath, ['scripts/exchange/make-workspace.mjs', out]);
const expected = JSON.parse(readFileSync(join(out, 'expected.json'), 'utf8'));
const pick = (dir: string): ExchangeFile[] => {
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
  const name = dir.split('/').pop()!;
  // As a browser folder pick gives them: the folder's own name first (webkitRelativePath)
  return walk(dir).map((f) => ({ path: `${name}/${relative(dir, f)}`, bytes: new Uint8Array(readFileSync(f)) }));
};
const file = (p: string): ExchangeFile => ({ path: p.split('/').pop()!, bytes: new Uint8Array(readFileSync(p)) });

{
  const ws = openWorkspace('Alder Kitchen exchange', pick(expected.root));
  check('the workspace opens in the browser port with no problems', !ws.problems.length, ws.problems.join(' / '));
  check('…its project and room locations are exactly what Codex\'s catalog gives under Node', ws.projectID === expected.projectID && eq(ws.locations, expected.catalog.locations));
  check('…both issued revisions, oldest first, the later one current', eq(ws.issued.map((r) => [r.revisionID, r.fingerprint]), expected.issued.map((r: { revisionID: string; fingerprint: string }) => [r.revisionID, r.fingerprint])) && eq(ws.issued.map((r) => r.head), [false, true]));
  check('…the approved return with its visit records', ws.returns.length === 1 && ws.returns[0].packageID === 'visit-1' && ws.returns[0].visits[0].measurements.length === 2);
  for (const n of ['visit-1', 'visit-2', 'visit-old', 'foreign', 'edited']) {
    const got = attempt(() => { const r = previewReturn(file(join(out, 'returns', `${n}.csx`))); return { status: r.status, additions: r.additions, fingerprint: r.fingerprint, visits: r.visits, issued: r.issuedRevisionID }; });
    check(`review of ${n}: the same result as Codex's review under Node (${expected.review[n].ok ? expected.review[n].value.status : 'refused'})`, eq(got, expected.review[n]), JSON.stringify(got));
  }
  // Approval writes the archive: not here
  const r2 = previewReturn(file(join(out, 'returns', 'visit-2.csx')));
  const approve = attempt(() => workspace('/workspace', 'approve', '/picked/visit-2.csx', r2.approvalToken));
  check('approving in the browser is refused: archive writes happen only in Cabinet Studio Exchange', !approve.ok && approve.error === READ_ONLY, approve.ok ? 'approved' : approve.error);
  const again = openWorkspace('Alder Kitchen exchange', pick(expected.root));
  check('…and nothing changed: still one approved return', again.returns.length === 1);
  const folderless = openWorkspace('x', pick(expected.root).map((f) => ({ ...f, path: f.path.split('/').slice(1).join('/') })));
  check('the files picked one by one (no folder name in their paths) open the same', eq(folderless.locations, ws.locations) && folderless.issued.length === 2);
}
{
  const broken = openWorkspace('Damaged registry', pick(expected.broken.root));
  check(`a workspace Codex refuses is refused here with Codex's message ("${expected.broken.catalog.error}")`, !expected.broken.catalog.ok && broken.problems.includes(expected.broken.catalog.error), broken.problems.join(' / '));
  const damaged = openWorkspace('Damaged package', pick(expected.damaged.root));
  check(`one changed byte in an issued drawing is caught ("${expected.damaged.catalog.error}")`, !expected.damaged.catalog.ok && damaged.problems.some((p) => p.includes(expected.damaged.catalog.error)), damaged.problems.join(' / '));
  const empty = openWorkspace('Random folder', [{ path: 'Random folder/notes.txt', bytes: new TextEncoder().encode('hello') }]);
  check('a folder that isn\'t an exchange workspace says so', empty.problems.length === 1 && /identity\.json/.test(empty.problems[0]));
}

// 4. Stage 2: binding desktop rooms to the registry's locations (explicit, verbatim, checked on every open)
{
  const reg = { ...expected.catalog, projectID: expected.projectID } as Registry;
  const by = (name: string, r: Registry = reg) => r.locations.find((x) => x.roomName === name && !x.retired)!;
  let job = normalize({ ...sampleProject(), projectId: expected.projectID } as Project);
  job = addRoom(job, 'Pantry'); job = addRoom(job, 'Mudroom'); job = switchRoom(job, roomTabs(job)[0].id);
  const [kitchenId, pantryId, mudId] = roomTabs(job).map((t) => t.id);
  const before = JSON.stringify(job);
  const priceBefore = priceQuote(job).total;
  check('rooms are never bound by name: a matching name is only a suggestion', suggestLocation('pantry', reg)?.roomName === 'Pantry' && !job.exchange);
  const steps: [string, string][] = [[kitchenId, 'Design room'], [pantryId, 'Pantry'], [mudId, 'Mudroom']];
  for (const [id, name] of steps) { const r = bindRoom(job, id, reg, by(name), '2026-12-11T00:00:00Z'); if ('error' in r) throw new Error(r.error); job = r.project; }
  check('three rooms bound, each to the registry tuple copied exactly', Object.keys(job.exchange!.rooms).length === 3 && steps.every(([id, n]) => { const b = job.exchange!.rooms[id], l = by(n).location; return b.propertyID === l.propertyID && b.floorID === l.floorID && b.roomID === l.roomID; }));
  check('the binding agrees with the registry (no issues)', checkBinding(job, reg).length === 0, JSON.stringify(checkBinding(job, reg)));
  const saved = normalize(JSON.parse(JSON.stringify(job)));
  check('the binding is kept in the project file (saved and opened again)', JSON.stringify(saved.exchange) === JSON.stringify(job.exchange));
  check('binding changes nothing else in the job (pricing, rooms, cabinets)', priceQuote(job).total === priceBefore && JSON.stringify({ ...job, exchange: undefined }) === JSON.stringify({ ...JSON.parse(before), exchange: undefined }));
  const tree = buildOutline(job);
  check('the outline groups by floor (Main floor, Lower level) by ID, labelled by name', tree.length === 2 && tree.every((n) => n.kind === 'floor') && tree.map((n) => n.label).join('|') === 'Main floor|Lower level', tree.map((n) => `${n.kind}:${n.label}`).join(' '));
  const err = (r: ReturnType<typeof bindRoom>) => ('error' in r ? r.error : 'bound');
  check('refused: another project\'s registry', /another project/.test(err(bindRoom(job, kitchenId, { ...reg, projectID: 'CSX-OTHER-001' }, by('Design room')))));
  check('refused: a location another room already is', /already/.test(err(bindRoom(job, kitchenId, reg, by('Pantry')))));
  check('refused: a location the registry doesn\'t have', /not in the exchange registry/.test(err(bindRoom(job, kitchenId, reg, { ...by('Pantry'), location: { ...by('Pantry').location, roomID: 'made-up-room' } }))));
  check('refused: a room that is not in this job', /not in this job/.test(err(bindRoom(job, 'room-nowhere', reg, by('Pantry')))));
  // The registry changed on the Mac: the pantry renamed, the mudroom moved to the main floor (Codex's edit-room)
  const edited = { ...expected.edited.catalog, projectID: expected.projectID } as Registry;
  const issues = checkBinding(job, edited);
  check('opened against the edited registry: the rename and the move are reported, nothing changed silently', issues.length === 2 && issues.some((i) => i.kind === 'renamed' && /Butler pantry/.test(i.message)) && issues.some((i) => i.kind === 'retired' && /Main floor › Mudroom/.test(i.message)), JSON.stringify(issues));
  const renamed = refreshNames(job, edited);
  check('taking the new names keeps every ID', renamed.exchange!.rooms[pantryId].roomName === 'Butler pantry' && renamed.exchange!.rooms[pantryId].roomID === job.exchange!.rooms[pantryId].roomID && checkBinding(renamed, edited).length === 1);
  const now = currentLocation(edited, job.exchange!.rooms[mudId])!;
  const moved = bindRoom(renamed, mudId, edited, now);
  check('the moved room is offered its current location (same room ID) and binds to it when asked', now.floorName === 'Main floor' && now.location.roomID === job.exchange!.rooms[mudId].roomID && !('error' in moved) && checkBinding(moved.project, edited).length === 0);
  check('refused: binding to a retired location', /retired/.test(err(bindRoom(job, mudId, edited, edited.locations.find((r) => r.retired)!))));
  const unbound = unbindRoom(unbindRoom(unbindRoom(job, kitchenId), pantryId), mudId);
  check('unbinding every room leaves no exchange data in the file', unbound.exchange === undefined);
  const plain = normalize(sampleProject());
  check('a job never bound is unchanged: no exchange field, and the outline shows rooms at the top as before', plain.exchange === undefined && buildOutline(plain).every((n) => n.kind === 'room'));
  check('the binding is marked private: it can never pass the customer package check', privateFields({ job: { exchange: job.exchange } }).length === 1);
  const removed = { ...job, rooms: (job.rooms ?? []).filter((r) => r.id !== mudId) } as Project;
  check('a bound room taken out of the job is reported, not silently dropped', checkBinding(removed, reg).some((i) => i.kind === 'orphan'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
