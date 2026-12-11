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
import { AUTHORITY, bindRoom, checkBinding, currentLocation, refreshNames, suggestLocation, unbindRoom, validateRegistry, type Registry } from '../src/model/exchange';
import { addRoom, roomTabs, switchRoom } from '../src/model/rooms';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { buildOutline } from '../src/model/outline';
import { privateFields } from '../src/model/presentation';
import { priceQuote } from '../src/model/quote';
import type { Project } from '../src/model/types';
import { alignmentFor, compareReadings, fieldReadings, loadScan, referenceOverlay, scanRevisions, stats } from '../src/exchange/reference';
import { proposeRoom, readRoomPlanExchange, digestJSON } from '../vendor/mobile-exchange/scan-to-design/room-proposal.mjs';
import { issuedPath, returnPath } from '../src/exchange/port';
import { roomProjects } from '../src/model/rooms';
import { footprint as deskFootprint, wallAxes, wallTransform } from '../src/model/layout';
import { samples, mudroom102 } from './review/samples';
import { copyFileSync, mkdirSync, writeFileSync } from 'fs';
import { pathToFileURL } from 'url';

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
  const [kitchenId0, pantryId, mudId] = roomTabs(job).map((t) => t.id);
  const before = JSON.stringify(job);
  const kitchenId = kitchenId0;
  const priceBefore = priceQuote(job).total;
  check('rooms are never bound by name: a matching name is only a suggestion', suggestLocation('pantry', reg)?.roomName === 'Pantry' && !job.exchange);
  const steps: [string, string][] = [[kitchenId, 'Design room'], [pantryId, 'Pantry'], [mudId, 'Mudroom']];
  for (const [id, name] of steps) { const r = bindRoom(job, id, reg, by(name), '2026-12-11T00:00:00Z'); if ('error' in r) throw new Error(r.error); job = r.project; }
  // The first room had the placeholder id 'room-1': binding gave it a permanent one (review finding 1)
  const placeholder = kitchenId;
  const kitchenNow = roomTabs(job)[0].id;
  check('the room with the placeholder id gets a permanent unique id when bound, never "room-1"', placeholder === 'room-1' && kitchenNow !== 'room-1' && /^room_/.test(kitchenNow) && !!job.exchange!.rooms[kitchenNow] && !job.exchange!.rooms['room-1'], `${placeholder} → ${kitchenNow}`);
  steps[0][0] = kitchenNow;
  check('three rooms bound, each to the registry tuple copied exactly', Object.keys(job.exchange!.rooms).length === 3 && steps.every(([id, n]) => { const b = job.exchange!.rooms[id], l = by(n).location; return b.propertyID === l.propertyID && b.floorID === l.floorID && b.roomID === l.roomID; }));
  check('the binding agrees with the registry (no issues)', checkBinding(job, reg).length === 0, JSON.stringify(checkBinding(job, reg)));
  const saved = normalize(JSON.parse(JSON.stringify(job)));
  check('the binding is kept in the project file (saved and opened again)', JSON.stringify(saved.exchange) === JSON.stringify(job.exchange));
  check('binding changes nothing else in the job (pricing, rooms, cabinets; only the placeholder room id is made permanent)', priceQuote(job).total === priceBefore && JSON.stringify({ ...job, exchange: undefined, roomId: 'room-1' }) === JSON.stringify({ ...JSON.parse(before), exchange: undefined }));
  const tree = buildOutline(job);
  check('the outline groups by floor (Main floor, Lower level) by ID, labelled by name', tree.length === 2 && tree.every((n) => n.kind === 'floor') && tree.map((n) => n.label).join('|') === 'Main floor|Lower level', tree.map((n) => `${n.kind}:${n.label}`).join(' '));
  const err = (r: ReturnType<typeof bindRoom>) => ('error' in r ? r.error : 'bound');
  check('refused: another project\'s registry', /another project/.test(err(bindRoom(job, kitchenNow, { ...reg, projectID: 'CSX-OTHER-001' }, by('Design room')))));
  check('refused: a location another room already is', /already/.test(err(bindRoom(job, kitchenNow, reg, by('Pantry')))));
  check('refused: a location the registry doesn\'t have', /not in the exchange registry/.test(err(bindRoom(job, kitchenNow, reg, { ...by('Pantry'), location: { ...by('Pantry').location, roomID: 'made-up-room' } }))));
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
  const unbound = unbindRoom(unbindRoom(unbindRoom(job, kitchenNow), pantryId), mudId);
  check('unbinding every room leaves no exchange data in the file', unbound.exchange === undefined);
  const plain = normalize(sampleProject());
  check('a job never bound is unchanged: no exchange field, and the outline shows rooms at the top as before', plain.exchange === undefined && buildOutline(plain).every((n) => n.kind === 'room'));
  check('the binding is marked private: it can never pass the customer package check', privateFields({ job: { exchange: job.exchange } }).length === 1);
  const removed = { ...job, rooms: (job.rooms ?? []).filter((r) => r.id !== mudId) } as Project;
  check('a bound room taken out of the job is reported, not silently dropped', checkBinding(removed, reg).some((i) => i.kind === 'orphan'));
}

// 5. Review findings at 5aa9dac: permanent room identity; authority and project enforced everywhere; fail closed
{
  const reg = { ...expected.catalog, projectID: expected.projectID } as Registry;
  const by = (name: string, r: Registry = reg) => r.locations.find((x) => x.roomName === name && !x.retired)!;
  const err = (r: ReturnType<typeof bindRoom>) => ('error' in r ? r.error : 'bound');
  // A one-room job: no stored room id at all
  const one = normalize({ ...sampleProject(), projectId: expected.projectID } as Project);
  const placeholder = roomTabs(one)[0].id;
  const b1 = bindRoom(one, placeholder, reg, by('Design room'));
  const id1 = 'error' in b1 ? '' : b1.project.roomId!;
  check('one-room job: binding stores a new permanent unique room id (not the "room-1" placeholder)', placeholder === 'room-1' && !one.roomId && /^room_/.test(id1) && !('error' in b1) && Object.keys(b1.project.exchange!.rooms).join() === id1 && roomTabs(b1.project)[0].id === id1, id1);
  const b2 = bindRoom(one, placeholder, reg, by('Design room'));
  check('…and two jobs bound the same way get different ids (unique, not derived)', !('error' in b2) && b2.project.roomId !== id1);
  const again = 'error' in b1 ? one : bindRoom(unbindRoom(b1.project, id1), id1, reg, by('Design room'));
  check('…unbinding and binding again keeps the permanent id', !('error' in again) && 'project' in again && again.project.roomId === id1 && !!again.project.exchange!.rooms[id1]);
  // 'room-1' stored on a room that isn't on screen (a job made multi-room before binding)
  let multi = addRoom(one, 'Pantry');
  const bm = bindRoom(multi, 'room-1', reg, by('Design room'));
  const offId = 'error' in bm ? '' : Object.keys(bm.project.exchange!.rooms)[0];
  check('a room off screen with the placeholder id is given a permanent id too', !('error' in bm) && offId !== 'room-1' && (bm.project.rooms ?? []).some((r) => r.id === offId) && !(bm.project.rooms ?? []).some((r) => r.id === 'room-1'));
  multi = 'error' in bm ? multi : bm.project;
  const legacy = { ...one, exchange: { authority: AUTHORITY, projectID: expected.projectID, rooms: { 'room-1': { ...by('Design room').location, propertyName: 'Primary property', floorName: 'Main floor', roomName: 'Design room', boundAt: 'x' } } } } as Project;
  check('a file bound under the placeholder (stage 2 preview) is reported for rebinding', checkBinding(legacy, reg).some((i) => i.kind === 'orphan' && /temporary room id/.test(i.message)));

  // Authority and project identity: binding, name refresh, current location, suggestions, checks
  const bound = 'error' in b1 ? one : b1.project;
  const foreignAuth = { ...reg, authority: 'someone.else' } as Registry;
  const otherProject = { ...reg, projectID: 'CSX-OTHER-001', locations: reg.locations.map((r) => ({ ...r, roomName: r.roomName + ' (other)' })) } as Registry;
  check('binding refused: a registry with another authority', /authority/.test(err(bindRoom(one, placeholder, foreignAuth, by('Design room')))));
  check('binding refused: a registry with no authority', /authority/.test(err(bindRoom(one, placeholder, { ...reg, authority: undefined }, by('Design room')))));
  check('binding refused: a job already bound to another exchange project, even if its project ID is changed to match', /already bound to a different/.test(err(bindRoom({ ...bound, projectId: 'CSX-OTHER-001' }, id1, otherProject, otherProject.locations[0]))));
  check('binding refused: a binding with another authority in the file', /already bound to a different/.test(err(bindRoom({ ...bound, exchange: { ...bound.exchange!, authority: 'someone.else' } }, id1, reg, by('Design room')))));
  check('name refresh ignores another project\'s registry (its names are never taken)', refreshNames(bound, otherProject) === bound);
  check('name refresh ignores a registry with another authority', refreshNames(bound, { ...foreignAuth, locations: otherProject.locations.map((r, i) => ({ ...r, location: reg.locations[i].location })) }) === bound);
  const cb = checkBinding(bound, otherProject);
  check('checking against another project reports only that (no rename or move taken from it)', cb.length >= 1 && cb.every((i) => i.kind === 'project'), JSON.stringify(cb));
  check('checking against a registry with another authority fails', checkBinding(bound, foreignAuth).some((i) => i.kind === 'registry'));

  // Malformed, foreign and conflicting registries fail closed (model)
  const L = reg.locations[0], M = reg.locations[1];
  const bad: [string, unknown][] = [
    ['not an object', null],
    ['no authority', { ...reg, authority: undefined }],
    ['another authority', foreignAuth],
    ['no project ID', { ...reg, projectID: undefined }],
    ['a malformed project ID', { ...reg, projectID: 'has spaces/slash' }],
    ['locations not a list', { ...reg, locations: {} }],
    ['a null location', { ...reg, locations: [...reg.locations, null] }],
    ['a malformed location ID', { ...reg, locations: [{ ...L, location: { ...L.location, roomID: 'bad id' } }, ...reg.locations.slice(1)] }],
    ['a missing floor ID', { ...reg, locations: [{ ...L, location: { propertyID: L.location.propertyID, roomID: L.location.roomID } }, ...reg.locations.slice(1)] }],
    ['a missing name', { ...reg, locations: [{ ...L, roomName: '' }, ...reg.locations.slice(1)] }],
    ['the same location twice', { ...reg, locations: [...reg.locations, { ...L, roomName: 'Copy' }] }],
    ['two current locations for one room', { ...reg, locations: [...reg.locations, { ...M, location: { ...M.location, floorID: 'another-floor' } }] }],
    ['a retired location with no current one', { ...reg, locations: [{ ...L, retired: true }, ...reg.locations.slice(1)] }],
    ['an unreadable retired flag', { ...reg, locations: [{ ...L, retired: 'yes' }, ...reg.locations.slice(1)] }],
  ];
  const leaks = bad.filter(([, r]) => {
    const R = r as Registry;
    const ok = validateRegistry(r).length > 0;
    const refused = (() => { try { return 'error' in bindRoom(one, placeholder, R, L); } catch { return true; } })();
    const quiet = (() => { try { return !suggestLocation('Design room', R) && !currentLocation(R, L.location); } catch { return true; } })();
    return !(ok && refused && quiet);
  }).map(([n]) => n);
  check(`${bad.length} malformed, foreign or conflicting registries are refused for binding, suggestions and current locations`, !leaks.length, leaks.join(', '));
  check('…and the good registry is accepted', validateRegistry(reg).length === 0);

  // Fail closed in the port: identity.json edited by hand (Codex's catalog skips checks without a project ID)
  const base = pick(expected.root);
  const swap = (f: (id: Record<string, unknown>) => unknown) => base.map((x) => x.path.endsWith('/identity.json') ? { ...x, bytes: new TextEncoder().encode(JSON.stringify(f(JSON.parse(new TextDecoder().decode(x.bytes))))) } : x);
  const noProject = openWorkspace('Alder Kitchen exchange', swap((id) => ({ ...id, projectID: undefined })));
  check('port: a registry without a project ID is refused (Codex\'s catalog alone would accept it)', noProject.problems.length > 0, noProject.problems.join(' / '));
  check('…and a return cannot be previewed against it', !attempt(() => previewReturn(file(join(out, 'returns', 'visit-2.csx')))).ok);
  const conflicting = openWorkspace('Alder Kitchen exchange', swap((id) => ({ ...id, locations: [...(id.locations as unknown[]), { ...M, location: { ...M.location, floorID: 'another-floor' } }] })));
  check('port: a conflicting registry is refused', conflicting.problems.length > 0, conflicting.problems.join(' / '));
  const foreignAuthority = openWorkspace('Alder Kitchen exchange', swap((id) => ({ ...id, authority: 'someone.else' })));
  check('port: a registry from another authority is refused', foreignAuthority.problems.length > 0);
  const notJson = openWorkspace('Alder Kitchen exchange', base.map((x) => x.path.endsWith('/identity.json') ? { ...x, bytes: new TextEncoder().encode('{not json') } : x));
  check('port: an unreadable registry is refused', notJson.problems.length > 0);
  const smuggled = openWorkspace('Alder Kitchen exchange', [...base, { path: 'Alder Kitchen exchange/Approved Returns/foreign.csx', bytes: new Uint8Array(readFileSync(join(out, 'returns', 'foreign.csx'))) }]);
  check('port: another project\'s package in the archive is refused, not listed', smuggled.problems.some((p) => /another project/.test(p)) && smuggled.returns.every((r) => r.packageID !== 'foreign'), smuggled.problems.join(' / '));
  const good = openWorkspace('Alder Kitchen exchange', base);
  check('…opening the good folder again clears the refusal; previews work', !good.problems.length && attempt(() => previewReturn(file(join(out, 'returns', 'visit-2.csx')))).ok);
  check('port: a return for another project is refused on preview', !attempt(() => previewReturn(file(join(out, 'returns', 'foreign.csx')))).ok);
}

// 6. Stages 4–5: reference scans and field measurements, read with Codex's scan-to-design code in the browser port
{
  const R = expected.scanned.reference;
  const ws = openWorkspace('Scanned exchange', pick(expected.scanned.root));
  check('the scanned workspace opens cleanly (two approved returns)', !ws.problems.length && ws.returns.length === 2, ws.problems.join(' / '));
  const kitchenLoc = R.kitchen;
  const pantryLoc = ws.locations.find((r) => r.roomName === 'Pantry')!.location;
  const revs = scanRevisions(ws, kitchenLoc);
  check('the kitchen has two scan revisions, numbered by their chain, the second the latest', revs.length === 2 && revs.map((r) => `${r.revisionID}:${r.number}/${r.of}:${r.latest}`).join() === 'scan-kitchen-r1:1/2:false,scan-kitchen-r2:2/2:true', JSON.stringify(revs));
  check('…captured against the current issued revision, in a verified shared capture space', revs.every((r) => !r.earlierIssue && r.sharedCaptureSpace && r.issuedFile));
  const r2 = revs[1];
  const scan = loadScan(ws, r2);
  check('the browser reads the scan revision exactly as Codex does under Node (same JSON digest and features)', scan.source.jsonSHA256 === R.jsonSHA256 && scan.features.length === R.features && scan.standing === 'estimated' && scan.units === 'm');
  const same = Object.entries(R.matrices as Record<string, number[]>).every(([k, matrix]) => proposeRoom(scan, R.target, { id: 'fixed-' + k, scanRevisionID: 'scan-kitchen-r2', matrix }).proposalSHA256 === R.proposals[k].sha);
  check('…and Codex\'s proposeRoom gives the same proposal (by digest) in the browser as under Node, for two alignments', same);

  // A job whose first room is bound to the kitchen
  let job = normalize({ ...sampleProject(), projectId: expected.projectID } as Project);
  const reg = { ...expected.scanned.catalog, projectID: expected.projectID } as Registry;
  const b = bindRoom(job, roomTabs(job)[0].id, reg, reg.locations.find((r) => r.roomName === 'Design room')!);
  if ('error' in b) throw new Error(b.error);
  job = b.project;
  const before = JSON.stringify(job), priceBefore = priceQuote(job).total, roomObj = job.room, cabObj = job.cabinets;
  const fit = referenceOverlay(ws, r2, { mode: 'fit', quarter: 0 }, job);
  const span = (k: 0 | 1 | 2, kind = 'wall') => { const v = fit.features.filter((f) => f.kind === kind).flatMap((f) => f.outline.map((p) => p[k])); return [Math.min(...v), Math.max(...v)]; };
  const near = (a: number, b: number, t = 1e-6) => Math.abs(a - b) <= t;
  const [x0, x1] = span(0), [z0, z1] = span(2), [y0, y1] = span(1);
  check('fitted alignment: the walls land on the design\'s frame, back-left corner at 0,0, floor at 0 (meters → inches once)', near(x0, 0) && near(z0, 0) && near(y0, 0) && near(x1, 4 / 0.0254) && near(z1, 3 / 0.0254) && near(y1, 2.5 / 0.0254), [x0, x1, z0, z1, y0, y1].map((n) => n.toFixed(4)).join(' '));
  check('…estimated width, depth and height (inches) beside the design\'s own', fit.estimates.map((e) => `${e.subject}:${e.estimate.toFixed(2)}:${e.design}`).join() === `width:157.48:${job.room.width},depth:118.11:${job.room.depth},height:98.43:${job.room.height}`, JSON.stringify(fit.estimates));
  check('…the alignment is explicit: fitted, quarter turn 0, an estimate not saved', fit.alignment.mode === 'fit' && /estimate, not saved/.test(fit.alignment.text) && fit.alignment.matrix.length === 16);
  check('…unresolved geometry flagged: the opening with no recognised wall, and the furniture as reference only', fit.unresolved.some((u) => u.code === 'unresolved-opening-parent' && u.featureIDs.includes('passage-unparented')) && fit.unresolved.some((u) => u.code === 'object') && fit.features.find((f) => f.id === 'passage-unparented')?.unresolved === 'unresolved-opening-parent');
  const turned = referenceOverlay(ws, r2, { mode: 'fit', quarter: 1 }, job);
  check('a quarter turn swaps the width and depth estimates', near(turned.estimates[0].estimate, 3 / 0.0254) && near(turned.estimates[1].estimate, 4 / 0.0254));
  const cap = referenceOverlay(ws, r2, { mode: 'capture', quarter: 0 }, job);
  check('capture coordinates: shown as captured, labelled not aligned, no rectangle claimed', cap.alignment.mode === 'capture' && /not aligned/.test(cap.alignment.text) && cap.kind === 'reference-only' && cap.estimates.length === 0);
  const pantryRev = scanRevisions(ws, pantryLoc)[0];
  const pantry = referenceOverlay(ws, pantryRev, { mode: 'fit', quarter: 0 }, job);
  check('the pantry\'s curved-wall capture (Codex\'s real-wire fixture) is reference only, its curved wall flagged', pantry.kind === 'reference-only' && pantry.unresolved.some((u) => u.code === 'curved-wall') && pantry.unresolved.some((u) => u.code === 'room-requires-reference-geometry'));

  // Cache: reused while nothing changed; dropped when the room's design, the alignment, the revision or the folder changes
  const h0 = stats.hits;
  check('cache: the same revision, alignment and design reuse the overlay', referenceOverlay(ws, r2, { mode: 'fit', quarter: 0 }, job) === fit && stats.hits > h0);
  const wider = { ...job, room: { ...job.room, width: job.room.width + 6 } };
  const ov2 = referenceOverlay(ws, r2, { mode: 'fit', quarter: 0 }, wider);
  check('cache: a changed room is recomputed (new design revision, new design width beside the same estimate)', ov2 !== fit && ov2.estimates[0].design === job.room.width + 6 && ov2.proposal.design.revisionID !== fit.proposal.design.revisionID && near(ov2.estimates[0].estimate, fit.estimates[0].estimate));
  const sameValues = { ...job, room: { ...job.room } };
  check('cache: a new room object is recomputed even with the same values (no stale object kept)', referenceOverlay(ws, r2, { mode: 'fit', quarter: 0 }, sameValues) !== fit);
  const r1 = referenceOverlay(ws, revs[0], { mode: 'fit', quarter: 0 }, job);
  check('cache: another scan revision is its own overlay (revision 1 measured 3.98 m wide)', r1 !== fit && near(r1.estimates[0].estimate, 3.98 / 0.0254) && r1.revision.revisionID === 'scan-kitchen-r1');
  const reopened = openWorkspace('Scanned exchange', pick(expected.scanned.root));
  check('cache: an overlay from a folder that was opened again is refused, not served stale', !attempt(() => referenceOverlay(ws, r2, { mode: 'fit', quarter: 0 }, job)).ok);
  const m0 = stats.misses;
  const fresh = referenceOverlay(reopened, scanRevisions(reopened, kitchenLoc)[1], { mode: 'fit', quarter: 0 }, job);
  check('…and the reopened folder is read again (cache emptied) with the same result', stats.misses > m0 && fresh !== fit && fresh.proposalSHA256 === fit.proposalSHA256);

  // Stage 5: field readings under Codex's provenance contract, compared with the scan's estimates
  const readings = fieldReadings(reopened, kitchenLoc);
  check('field readings: the four from the approved visit, as Codex reads them under Node', eq(readings.map((r) => r.id).sort(), R.readings));
  const cmp = compareReadings(reopened, fresh);
  const row = (s: string) => cmp.rows.find((r) => r.subject === s)!;
  check('width: tape 157.5 in and laser 4002 mm (157.56 in), both verified with observer and time; they disagree, and differ from the scan', row('width').field.length === 2 && row('width').verifiedDisagreement && row('width').scanDisagreement && row('width').field.every((f) => f.standing === 'verified' && f.observer && f.verifiedAt) && near(row('width').field.find((f) => f.unit === 'mm')!.valueInches, 4002 / 25.4));
  check('depth: one laser reading, verified; its difference from the scan is given', row('depth').field.length === 1 && row('depth').field[0].instrument === 'laser' && near(row('depth').field[0].deltaFromScanInches!, 118 - 3 / 0.0254));
  check('height: a manual reading only: shown, never counted as verified', row('height').field.length === 1 && row('height').field[0].standing === 'manual' && !row('height').verifiedDisagreement && !row('height').scanDisagreement);
  const turnedNode = proposeRoom(scan, R.target, { id: 'fixed-turned', scanRevisionID: 'scan-kitchen-r2', matrix: R.matrices.turned });
  check('…and the comparison has the same digest as Codex\'s under Node', compareReadings(reopened, { ...fresh, proposal: turnedNode, proposalSHA256: turnedNode.proposalSHA256 } as typeof fresh).comparisonSHA256 === R.comparison);
  check('the pantry has no field readings (none were taken there)', fieldReadings(reopened, pantryLoc).length === 0);

  // Nothing above touched the design: geometry, pricing, objects
  check('reading scans, overlays and comparisons leaves the job untouched (same JSON, same objects, same price)', JSON.stringify(job) === before && job.room === roomObj && job.cabinets === cabObj && priceQuote(job).total === priceBefore);
  check('nothing from a scan or reading is in the project (customer packages can\'t carry it)', !/scan-kitchen|Field tech|m-width/.test(JSON.stringify(job)) && privateFields({ job: { room: job.room, cabinets: job.cabinets } }).length === 0);

  // Wall-coordinate parity: Codex's wall poses and footprints (room-application.mjs, internal) against the desktop
  // layout engine, for the sample jobs. The module is copied with an export line added (never edited in vendor/).
  const dir = resolve('node_modules/.cache/parity');
  mkdirSync(join(dir, 'scan-to-design'), { recursive: true });
  for (const f of ['adapter.mjs', 'scan-to-design/roomplan.mjs', 'scan-to-design/room-proposal.mjs', 'scan-to-design/field-review.mjs']) copyFileSync(join('vendor/mobile-exchange', f), join(dir, f));
  writeFileSync(join(dir, 'scan-to-design/room-application.mjs'), readFileSync('vendor/mobile-exchange/scan-to-design/room-application.mjs', 'utf8') + '\nexport { wallPose as __wallPose, footprint as __footprint, openingFootprint as __openingFootprint };\n');
  const codex = await import(pathToFileURL(join(dir, 'scan-to-design/room-application.mjs')).href) as { __wallPose: (r: unknown, w: string, o: number, i?: number) => number[][]; __footprint: (r: unknown, c: unknown) => { x: number[]; z: number[]; y: number[] }; __openingFootprint: (r: unknown, o: unknown) => { axis: string; plane: number; along: number[] } };
  const withOpenings = normalize(sampleProject());
  withOpenings.openings = (['back', 'left', 'right', 'front'] as const).map((wall, i) => ({ id: `op-${wall}`, name: `${wall} opening`, kind: (['door', 'window', 'cased', 'open'] as const)[i], wall, offset: 8 + i * 7.25, width: 30 + i, height: i === 1 ? 40 : 80, sill: i === 1 ? 36 : 0 }) as NonNullable<Project['openings']>[number]);
  const jobs = [...samples().projects, normalize({ ...sampleProject(), cabinets: mudroom102() } as Project), withOpenings];
  const rooms = jobs.flatMap((p) => roomProjects(p));
  let walls = 0, cabs = 0, opens = 0; const bad: string[] = [];
  const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  for (const p of rooms) {
    for (const wall of ['back', 'left', 'right', 'front'] as const) for (const [offset, inset] of [[0, 0], [12.5, 0], [30, 3.25], [p.room.width / 3, 1]]) {
      const [origin, along, out] = codex.__wallPose(p.room, wall, offset, inset);
      const d = wallTransform(p.room, wall, offset, inset), ax = wallAxes[wall];
      walls++;
      if (!close(origin[0], d.pos[0]) || !close(origin[1], d.pos[2]) || !eq(along, ax.along) || !eq(out, ax.out)) bad.push(`pose ${wall} ${offset}/${inset}`);
    }
    for (const c of p.cabinets) {
      if (c.island && c.islandSides && ![1, 2].includes(c.islandSides)) continue;
      const k = codex.__footprint(p.room, { ...c, id: 'c' + digestJSON(c.id).slice(0, 16) });
      const d = deskFootprint(p.room, c);
      cabs++;
      if (!close(k.x[0], d.x0) || !close(k.x[1], d.x1) || !close(k.z[0], d.z0) || !close(k.z[1], d.z1) || !close(k.y[0], d.y0) || !close(k.y[1], d.y1)) bad.push(`cabinet ${c.wall} ${c.offset}`);
    }
    for (const o of p.openings ?? []) {
      const k = codex.__openingFootprint(p.room, { ...o, id: 'o' + digestJSON(o.id).slice(0, 16) });
      const a = wallTransform(p.room, o.wall, o.offset).pos, e = wallTransform(p.room, o.wall, o.offset + o.width).pos;
      const ax = k.axis === 'x' ? 0 : 2;
      opens++;
      if (!close(k.along[0], Math.min(a[ax], e[ax])) || !close(k.along[1], Math.max(a[ax], e[ax])) || !close(k.plane, a[2 - ax])) bad.push(`opening ${o.wall} ${o.offset}`);
    }
  }
  check(`wall-coordinate parity: Codex's wall poses, cabinet footprints and openings match the desktop layout engine (${walls} poses, ${cabs} cabinets, ${opens} openings in ${rooms.length} rooms)`, !bad.length && cabs > 20 && opens > 0, bad.slice(0, 5).join('; '));
  void issuedPath; void returnPath; void readRoomPlanExchange; void alignmentFor;
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
