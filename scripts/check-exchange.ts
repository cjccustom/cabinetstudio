// W9 (stages 1-3): the exchange port, identity binding and consultation review, on synthetic workspaces.
//
// Built with the same node:* stand-ins as the browser app (package.json passes esbuild the aliases), so the
// port runs here exactly as it does in the app. The reference is Codex's own code under real Node:
// scripts/exchange/make-workspace.mjs makes the workspaces with workspace.mjs and records what Node saw.
// This file reads real files only through `fs`/`crypto` (no `node:` prefix), which the aliases leave alone.
// It is started without a script path (node -e import(...)): bundled into one file, Codex's modules would
// otherwise take the bundle for themselves run as a command and run their command-line entry points.
import { execFileSync } from 'child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { createHash as nodeHash, randomBytes } from 'crypto';
import { join, relative, resolve } from 'path';
import { createHash } from '../src/exchange/node/crypto';
import { READ_ONLY } from '../src/exchange/node/fs';
import { openWorkspace, previewReturn, type ExchangeFile } from '../src/exchange/port';
import { workspace } from '../mobile-exchange/desktop/workspace.mjs';
import { AUTHORITY, bindRoom, checkBinding, currentLocation, refreshNames, suggestLocation, unbindRoom, validateRegistry, type Registry } from '../src/model/exchange';
import { addRoom, roomTabs, switchRoom } from '../src/model/rooms';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { buildOutline } from '../src/model/outline';
import { privateFields } from '../src/model/presentation';
import { priceQuote } from '../src/model/quote';
import type { Project } from '../src/model/types';
import { alignmentFor, compareReadings, fieldReadings, loadScan, referenceOverlay, scanRevisions, stats } from '../src/exchange/reference';
import { proposeRoom, readRoomPlanExchange, digestJSON } from '../mobile-exchange/scan-to-design/room-proposal.mjs';
import { issuedPath, returnPath } from '../src/exchange/port';
import { roomProjects } from '../src/model/rooms';
import { footprint as deskFootprint, wallAxes, wallTransform } from '../src/model/layout';
import { samples, mudroom102 } from './review/samples';
import { copyFileSync, mkdirSync, writeFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { decideSave, draftFates, LINEAGE_MAX, nextLineage, saveToken, writeSurvived } from '../src/model/saveGuard';
import { claimDecision, giveBack, headOf, interruptedSave } from '../src/model/saveRegister';
import { patchOpening, provenanceNote } from '../src/model/openingProvenance';
import { addAlt, switchAlt, activeAltId } from '../src/model/alternatives';
import { listSnapshots, snapshotProject, takeSnapshot, type KV } from '../src/snapshots';
import { recordClientApproval, releaseStatus, releasedChanged } from '../src/model/release';
import { blocking, designChecks } from '../src/model/validate';
import { designFingerprint } from '../src/model/revisions';
import { guardApplication, jobRoomsDigest, roomStateDigest } from '../src/exchange/roomState';
import { commitApplication, defaultChoices, prepareApplication, previewApplication } from '../src/exchange/apply';
import { undoRoomApplication } from '../mobile-exchange/scan-to-design/room-application.mjs';
import { ROOM_KEYS, activeRoomId } from '../src/model/rooms';
import type { MeasurementChoice } from '../mobile-exchange/scan-to-design/room-application.mjs';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? ` (${detail})` : ''}`); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameLoc = (a: { propertyID: string; floorID: string; roomID: string } | undefined, b: { propertyID: string; floorID: string; roomID: string }) => !!a && a.propertyID === b.propertyID && a.floorID === b.floorID && a.roomID === b.roomID;
const attempt = <T>(f: () => T): { ok: true; value: T } | { ok: false; error: string } => { try { return { ok: true, value: f() }; } catch (e) { return { ok: false, error: (e as Error).message }; } };

// 1. The app and test fixtures have one shared implementation.
{
  const root = 'mobile-exchange';
  const prov = JSON.parse(readFileSync(join(root, 'PROVENANCE.json'), 'utf8')) as { commit: string; files: Record<string, string> };
  const absent = Object.keys(prov.files).filter((file) => !existsSync(join(root, file)));
  check('shared exchange keeps the complete imported module and fixture set', absent.length === 0, absent.join(', '));
  let upstream = 'not fetched (verified at integration)';
  try {
    execFileSync('git', ['cat-file', '-e', prov.commit + '^{commit}'], { stdio: 'ignore' });
    upstream = 'same';
  } catch { /* a shallow consumer may not hold the mobile checkpoint */ }
  if (upstream === 'same') {
    const matches = Object.entries(prov.files).every(([file, digest]) => {
      const bytes = execFileSync('git', ['show', `${prov.commit}:mobile-exchange/${file}`], { maxBuffer: 1 << 26 });
      return nodeHash('sha256').update(bytes).digest('hex') === digest;
    });
    if (!matches) upstream = 'different';
  }
  check(`historical import hashes match ${prov.commit}: ${upstream}`, upstream !== 'different');
  check('one implementation: no vendored exchange directory', !existsSync(join('vendor', root)));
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
  // layout engine, for the sample jobs. The module is copied with an export line added (the source file itself is unchanged).
  const dir = resolve('node_modules/.cache/parity');
  mkdirSync(join(dir, 'scan-to-design'), { recursive: true });
  for (const f of ['adapter.mjs', 'scan-to-design/roomplan.mjs', 'scan-to-design/room-proposal.mjs', 'scan-to-design/field-review.mjs']) copyFileSync(join('mobile-exchange', f), join(dir, f));
  writeFileSync(join(dir, 'scan-to-design/room-application.mjs'), readFileSync('mobile-exchange/scan-to-design/room-application.mjs', 'utf8') + '\nexport { wallPose as __wallPose, footprint as __footprint, openingFootprint as __openingFootprint };\n');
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


// 7. Stage 6: revision-based conflict protection (step 1), then scan-to-design through Codex's modules (step 2)
{
  // 7a. Another window's newer save is never written over
  check('save guard: an unchanged stored copy is written; another window’s newer one is refused; an identical one is not rewritten',
    decideSave('A', 'A', 'B') === 'write' && decideSave(null, null, 'B') === 'write' && decideSave('C', 'A', 'B') === 'conflict' && decideSave('B', 'A', 'B') === 'same' && decideSave(null, 'A', 'B') === 'conflict');

  // 7b. The room-state digest covers every room field and the construction settings; nothing else moves it
  const A = expected.applying;
  const ws = openWorkspace('Scan-to-design exchange', pick(A.root));
  check('the scan-to-design workspace opens cleanly', !ws.problems.length, ws.problems.join(' / '));
  const reg = { projectID: ws.projectID, authority: AUTHORITY, locations: ws.locations } as Registry;
  const where = (loc: unknown) => ws.locations.find((r) => eq(r.location, loc))!;
  const fresh = (): Project => {
    let j = normalize({ ...sampleProject(), projectId: expected.projectID } as Project);
    j = addRoom(j, 'Pantry'); j = switchRoom(j, roomTabs(j)[0].id);
    const b = bindRoom(j, roomTabs(j)[0].id, reg, where(A.kitchen));
    if ('error' in b) throw new Error(b.error);
    return b.project;
  };
  const job = fresh();
  const rid = activeRoomId(job);
  const d0 = roomStateDigest(job, rid)!;
  const mutate: Record<string, (p: Project) => Project> = {
    room: (p) => ({ ...p, room: { ...p.room, height: p.room.height + 0.0625 } }),
    slopes: (p) => ({ ...p, room: { ...p.room, slopes: { back: { knee: 60, pitch: 8 } } as Project['room']['slopes'] } }),
    cabinets: (p) => ({ ...p, cabinets: p.cabinets.map((c, i) => (i ? c : { ...c, offset: c.offset + 0.0625 })) }),
    openings: (p) => ({ ...p, openings: [...(p.openings ?? []), { id: 'o-x', name: 'Door x', kind: 'door', wall: 'left', offset: 3, width: 30, height: 80, sill: 0, trim: { flat: 3.5 } }] }),
    panels: (p) => ({ ...p, panels: [...(p.panels ?? []), { id: 'panel-x' } as never] }),
    roomTrim: (p) => ({ ...p, roomTrim: { ...(p.roomTrim ?? {}), crown: 'X-1' } as Project['roomTrim'] }),
    wallFinishes: (p) => ({ ...p, wallFinishes: { back: 'paint' } as never }),
    lights: (p) => ({ ...p, lights: [{ id: 'l' } as never] }),
    floor: (p) => ({ ...p, floor: { kind: 'tile' } as never }),
    ceiling: (p) => ({ ...p, ceiling: { kind: 'beams' } as never }),
    ladder: (p) => ({ ...p, ladder: { on: true } as never }),
    tvs: (p) => ({ ...p, tvs: [{ id: 'tv' } as never] }),
    details: (p) => ({ ...p, details: [{ id: 'd' } as never] }),
    drawings: (p) => ({ ...p, drawings: { ...(p.drawings ?? {}), notes: 'changed' } as never }),
    cabLighting: (p) => ({ ...p, cabLighting: { on: true } as never }),
    settings: (p) => ({ ...p, settings: { ...p.settings, toeKick: (p.settings as { toeKick?: number }).toeKick === 4 ? 5 : 4 } as never }),
  };
  const moved = Object.entries(mutate).filter(([, f]) => roomStateDigest(f(job), rid) === d0).map(([k]) => k);
  check(`room-state digest: every room field (${ROOM_KEYS.length}), slopes and the construction settings change it`, !moved.length && ROOM_KEYS.every((k) => k in mutate), moved.join(', '));
  check('room-state digest: unchanged by a copy of the job, by a rename or by another room’s edit; packed and on screen agree',
    roomStateDigest(structuredClone(job), rid) === d0 && roomStateDigest({ ...job, roomName: 'Renamed' }, rid) === d0 &&
    roomStateDigest({ ...job, rooms: job.rooms!.map((r) => ({ ...r, cabinets: [] })) }, rid) === d0 &&
    roomStateDigest(switchRoom(job, roomTabs(job)[1].id), rid) === d0);

  // 7c. Update the kitchen: a job with cabinets on the back wall only (nothing moves when width and depth change)
  const backOnly = (p: Project): Project => ({ ...p, room: { width: 150, depth: 120, height: 96 }, cabinets: p.cabinets.filter((c) => c.wall === 'back' && !c.island && !(c.wallInset ?? 0) && c.offset + c.width <= 140).slice(0, 3), openings: [] });
  const kjob = backOnly(job);
  const revs = scanRevisions(ws, A.kitchen);
  const krev = revs.find((r) => r.revisionID === 'scan-kitchen-b-r1')!;
  const setup = prepareApplication(ws, kjob, { kind: 'update-room', location: A.kitchen, rev: krev, align: { mode: 'fit', quarter: 0 } });
  check('the clean kitchen capture is representable (Codex: rectangular-preview) and its readings are compared', !setup.reasons.length && setup.proposal.kind === 'rectangular-preview' && setup.observations.length === 4 && !!setup.comparison, setup.reasons.join(' / '));
  const pv0 = previewApplication(setup, kjob, defaultChoices());
  check('keeping the design everywhere is refused while the width’s verified readings disagree (a reason is required, Codex)', !pv0.ready && /Explain each/.test(pv0.error ?? ''), pv0.error ?? 'no error');
  const row = (sub: string) => setup.comparison!.rows.find((r) => r.subject === sub)!;
  const tape = row('width').field.find((f) => f.instrument === 'tape')!, laserD = row('depth').field.find((f) => f.instrument === 'laser')!;
  const manualH = row('height').field.find((f) => f.standing === 'manual')!;
  const choices: MeasurementChoice[] = [
    { subject: 'width', action: 'use-verified', observationID: tape.id, reason: 'Tape at counter height; the laser shot hit the casing' },
    { subject: 'depth', action: 'use-verified', observationID: laserD.id, reason: 'Verified laser reading' },
    { subject: 'height', action: 'keep-design' },
  ];
  const tryManual = previewApplication(setup, kjob, [choices[0], choices[1], { subject: 'height', action: 'use-verified', observationID: manualH.id, reason: 'manual' }]);
  check('a manual (unverified) reading can’t be applied', !tryManual.ready && /exact field-verified/.test(tryManual.error ?? ''), tryManual.error ?? '');
  const tryEstimate = previewApplication(setup, kjob, [choices[0], choices[1], { subject: 'height', action: 'use-estimate' as never }]);
  check('an estimate can’t be applied to an existing room (only keep-design or a verified reading)', !tryEstimate.ready && !!tryEstimate.error);
  const pv = previewApplication(setup, kjob, choices);
  check('with explicit decisions Codex plans the change: before → after for each dimension and each wall',
    pv.ready && pv.rows.map((r) => `${r.subject}:${r.before}->${r.after}`).join() === 'width:150->157.5,depth:120->118,height:96->96' && pv.walls.map((w) => `${w.wall}:${w.after}`).join() === 'back:157.5,front:157.5,left:118,right:118', JSON.stringify(pv.rows) + (pv.error ?? ''));
  check('the preview names the scan’s openings as reference only for an existing room', pv.openings.filter((o) => /reference/.test(o.status)).length === 2);
  const before = structuredClone(kjob);
  const out1 = commitApplication(ws, kjob, setup, pv.action!, choices, { at: '2026-12-11T12:00:00Z' });
  check('apply: refused nothing for a sound job', 'project' in out1, 'errors' in out1 ? out1.errors.join(' / ') : '');
  if ('project' in out1) {
    const nx = out1.project, rec = out1.record;
    check('apply: the room takes exactly the chosen readings; everything else in the room is untouched',
      nx.room.width === 157.5 && nx.room.depth === 118 && nx.room.height === 96 && eq(nx.cabinets, before.cabinets) && eq(nx.openings, before.openings) && eq(nx.rooms, before.rooms) && eq(nx.settings, before.settings));
    check('apply: cabinet placements are kept exactly (same walls, offsets, insets; nothing repositioned)', nx.cabinets.every((c, i) => c.wall === before.cabinets[i].wall && c.offset === before.cabinets[i].offset && c.wallInset === before.cabinets[i].wallInset));
    check('provenance: the scan’s estimates, all four field readings (verified and manual), each decision with its reason, and the source are kept',
      rec.kind === 'update-room' && rec.estimates.length === 3 && rec.estimates.every((e) => e.standing === 'estimated') && rec.observations.length === 4 &&
      rec.decisions.find((d) => d.subject === 'width')!.observationID === tape.id && rec.decisions.find((d) => d.subject === 'width')!.reason!.startsWith('Tape') &&
      rec.source.scanRevisionID === 'scan-kitchen-b-r1' && !!rec.source.jsonSHA256 && !!rec.receiptSHA256 && rec.before.state === setup.base && rec.after.state === roomStateDigest(nx, rid));
    check('manufacturing release untouched: no site measurement recorded, estimates never become field checks', eq(nx.release, before.release) && !JSON.stringify(nx.release ?? {}).includes('157.5'));
    // Exact undo with Codex's receipt (and the job before is what the store's single undo step restores)
    const k = setup.target.design;
    const appliedDesign = { ...structuredClone(k), room: structuredClone({ ...k.room, width: 157.5, depth: 118, height: 96 }), revisionID: 'room-apply:' + rec.actionSHA256 };
    const receipt = { version: 1, actionSHA256: rec.actionSHA256, designID: k.id, appliedRevisionID: appliedDesign.revisionID, appliedDesignSHA256: digestJSON(appliedDesign), previous: structuredClone(k.room) };
    check('undo: the recorded receipt is Codex’s for exactly this applied design, and it restores the exact previous room',
      digestJSON(receipt) === rec.receiptSHA256 && eq(undoRoomApplication(appliedDesign as never, { ...receipt, receiptSHA256: rec.receiptSHA256! } as never).room, k.room));
    const tamperedDesign = { ...appliedDesign, room: { ...appliedDesign.room, width: 157.4375 } };
    check('undo: refused by Codex once the applied room was changed afterwards', !attempt(() => undoRoomApplication(tamperedDesign as never, { ...receipt, receiptSHA256: rec.receiptSHA256! } as never)).ok);
    const diff = Object.keys({ ...nx, ...before }).filter((key) => !eq((nx as never)[key], (before as never)[key]));
    check('one transaction: only the room size and the job’s exchange record differ (so one undo step restores the job byte for byte)', eq(diff.sort(), ['exchange', 'room']), diff.join());
    // Duplicates and stale previews
    const again = commitApplication(ws, nx, setup, pv.action!, choices);
    check('duplicate: applying the same preview again is refused (room changed, already applied)', 'errors' in again && again.errors.some((e) => /changed since the preview/.test(e)) && again.errors.some((e) => /already been applied/.test(e)), 'errors' in again ? again.errors.join(' / ') : 'applied twice');
    const edited = { ...kjob, cabinets: kjob.cabinets.map((c, i) => (i ? c : { ...c, offset: c.offset + 1 })) };
    const stale = commitApplication(ws, edited, setup, pv.action!, choices);
    check('stale preview: a cabinet moved after the preview (this window or another) refuses the apply', 'errors' in stale && stale.errors.some((e) => /changed since the preview/.test(e)));
    const other = { ...kjob, projectId: 'CSX-OTHER-002' };
    const switched = commitApplication(ws, other, setup, pv.action!, choices);
    check('project switching: another job open refuses the apply', 'errors' in switched && switched.errors.some((e) => /isn’t the exchange project/.test(e)));
    const otherRoom = switchRoom(kjob, roomTabs(kjob)[1].id);
    const offScreen = commitApplication(ws, otherRoom, setup, pv.action!, choices);
    check('room switching: the preview’s room no longer on screen refuses the apply', 'errors' in offScreen && offScreen.errors.some((e) => /isn’t on screen/.test(e)));
    const blocked = commitApplication(ws, kjob, setup, pv.action!, choices, { savesBlocked: true });
    check('a window holding changes another window saved over can’t apply', 'errors' in blocked && blocked.errors.some((e) => /Another window/.test(e)));
    const tampered = commitApplication(ws, kjob, setup, { ...pv.action!, next: { ...pv.action!.next, width: 200 } }, choices);
    check('a tampered action is refused by Codex (recomputed from the live design)', 'errors' in tampered && tampered.errors.some((e) => /changed since review/.test(e)));
    // Cache: the overlay for the room is recomputed for the new size
    const m0 = stats.misses;
    const ov = referenceOverlay(ws, krev, { mode: 'fit', quarter: 0 }, nx);
    check('cache invalidation: the overlay is recomputed for the applied room and compares the scan with the new size', stats.misses > m0 && ov.estimates.find((e) => e.subject === 'width')!.design === 157.5);
  }

  // 7d. Bindings checked before any geometry: retired, duplicate, foreign, placeholder, malformed
  const g = (p: Project, over: Partial<Parameters<typeof guardApplication>[0]> = {}) => guardApplication({ project: p, ws, location: A.kitchen, roomId: activeRoomId(p), base: roomStateDigest(p, activeRoomId(p))!, generation: ws.generation, ...over });
  check('guard: a sound job passes', g(kjob).length === 0, g(kjob).join(' / '));
  const dup = { ...kjob, exchange: { ...kjob.exchange!, rooms: { ...kjob.exchange!.rooms, [roomTabs(kjob)[1].id]: { ...kjob.exchange!.rooms[rid] } } } };
  check('guard: two rooms bound to the scan’s location are refused', g(dup).some((e) => /Two rooms|More than one room/.test(e)));
  const retiredWs = { ...ws, locations: ws.locations.map((r) => (eq(r.location, A.kitchen) ? { ...r, retired: true } : r)).concat([{ ...where(A.kitchen), location: { ...A.kitchen, floorID: 'floor-new' } }]) };
  check('guard: a location retired in the registry is refused', g(kjob, { ws: retiredWs }).some((e) => /retired/.test(e)));
  const foreignAuth = { ...kjob, exchange: { ...kjob.exchange!, authority: 'someone.else' } };
  check('guard: a binding with another authority is refused', g(foreignAuth).some((e) => /authority|different exchange/.test(e)));
  const placeholder = { ...kjob, roomId: undefined, exchange: { ...kjob.exchange!, rooms: { 'room-1': kjob.exchange!.rooms[rid] } } } as Project;
  check('guard: a room under the temporary id is refused', g(placeholder, { roomId: 'room-1' }).some((e) => /permanent id|temporary room id/.test(e)));
  check('guard: a malformed location is refused', g(kjob, { location: { propertyID: 'bad id', floorID: '', roomID: '' } }).some((e) => /malformed/.test(e)));
  check('guard: a conflicting binding (room bound elsewhere) is refused', g(kjob, { location: where(A.mudroom).location }).some((e) => /different location/.test(e)));
  check('guard: a malformed registry is refused before any geometry', g(kjob, { ws: { ...ws, locations: [...ws.locations, ws.locations[0]] } }).length > 0);
  check('guard: a stale folder opening is refused', g(kjob, { generation: ws.generation - 1 }).some((e) => /opened again/.test(e)));

  // 7e. A new room from the mudroom capture (no room of the job is the mudroom yet)
  const mrev = scanRevisions(ws, A.mudroom)[0];
  const ns = prepareApplication(ws, kjob, { kind: 'new-room', location: A.mudroom, rev: mrev, align: { mode: 'fit', quarter: 0 } });
  const npv = previewApplication(ns, kjob, defaultChoices());
  check('new room: representable, starts from the scan’s estimated rectangle and its door (estimated)', !ns.reasons.length && npv.ready && ns.newOpenings.length === 1 && ns.newOpenings[0].opening.kind === 'door' && Math.abs(npv.rows[0].after - 2.4 / 0.0254) < 1e-9, ns.reasons.join(' / ') + (npv.error ?? ''));
  const made = commitApplication(ws, kjob, ns, npv.action!, defaultChoices(), { at: '2026-12-11T12:05:00Z' });
  check('new room: created, on screen, bound to the mudroom location in the same step', 'project' in made && roomTabs(made.project).length === roomTabs(kjob).length + 1 && made.project.roomName === 'Mudroom' && eq(made.project.exchange!.rooms[activeRoomId(made.project)] && { ...A.mudroom }, { ...A.mudroom }) && sameLoc(made.project.exchange!.rooms[activeRoomId(made.project)], A.mudroom), 'errors' in made ? made.errors.join(' / ') : '');
  if ('project' in made) {
    const back = switchRoom(made.project, rid);
    check('new room: the other rooms are untouched', roomStateDigest(back, rid) === roomStateDigest(kjob, rid) && roomStateDigest(back, roomTabs(kjob)[1].id) === roomStateDigest(kjob, roomTabs(kjob)[1].id));
    check('new room: provenance marks its size and openings as estimated', made.record.kind === 'new-room' && made.record.openings?.[0].standing === 'estimated' && made.record.decisions.every((d) => d.action === 'keep-design') && made.record.estimates.length === 3);
    const twice = commitApplication(ws, made.project, ns, npv.action!, defaultChoices());
    check('new room: creating it twice is refused (location bound, job’s rooms changed)', 'errors' in twice && twice.errors.some((e) => /already bound/.test(e)) && twice.errors.some((e) => /rooms have changed/.test(e)));
  }

  // 7f. A room with cabinets that would move: flagged by name, never moved, refused
  const full = { ...job, room: { width: 150, depth: 120, height: 96 }, openings: [] };
  const fs = prepareApplication(ws, full, { kind: 'update-room', location: A.kitchen, rev: krev, align: { mode: 'fit', quarter: 0 } });
  const fpv = previewApplication(fs, full, choices);
  const moving = fpv.affected.filter((a) => a.blocking);
  console.log('     e.g. ' + moving.map((m) => m.text).slice(0, 2).join(' | '));
  check('conflicts: cabinets that would move, leave the room or collide are named and block the apply', !fpv.ready && moving.length > 0 && moving.every((a) => !/cabinet-\d/.test(a.text)), moving.map((m) => m.text).slice(0, 3).join(' | '));
  const forced = commitApplication(ws, full, fs, fpv.action!, choices);
  check('conflicts: applying anyway is refused by Codex; nothing is moved', 'errors' in forced && forced.errors.some((e) => /Resolve room application conflicts/.test(e)));

  // 7g. Unsupported geometry stays reference-only
  const sws = openWorkspace('Scanned exchange', pick(expected.scanned.root));
  const srevs = scanRevisions(sws, expected.scanned.reference.kitchen);
  const pantry = sws.locations.find((r) => r.roomName === 'Pantry')!.location;
  const r2 = prepareApplication(sws, { ...kjob }, { kind: 'update-room', location: expected.scanned.reference.kitchen, rev: srevs.find((r) => r.revisionID === 'scan-kitchen-r2')!, align: { mode: 'fit', quarter: 0 } });
  const curved = prepareApplication(sws, kjob, { kind: 'new-room', location: pantry, rev: scanRevisions(sws, pantry)[0], align: { mode: 'fit', quarter: 0 } });
  check('reference-only: an unplaceable opening and a curved wall keep the capture from being applied', r2.reasons.length > 0 && curved.reasons.length > 0 && !previewApplication(r2, kjob, choices).ready && !previewApplication(curved, kjob, defaultChoices()).ready, [...r2.reasons, ...curved.reasons].join(' / '));
  const ws2 = openWorkspace('Scan-to-design exchange', pick(A.root));
  const asCaptured = prepareApplication(ws2, kjob, { kind: 'update-room', location: A.kitchen, rev: scanRevisions(ws2, A.kitchen)[0], align: { mode: 'capture', quarter: 0 } });
  check('an unaligned (as captured) scan can’t be applied', asCaptured.reasons.some((r) => /Fitted/.test(r)));

  // 8. Consolidation (CS-660). 7g opened the folder again, so this section works on its own opening.
  const ws3 = openWorkspace('Scan-to-design exchange', pick(A.root));
  // 8a. The atomic save register's pure parts: the head decided against, and the copy's token
  check('save register: while the stored copy and its marker agree (the app wrote it), the register’s head decides, even ahead of this window’s view',
    headOf({ token: 'A', at: 1 }, 'K', 'K') === 'A' && headOf({ token: 'A', at: 1 }, 'A', 'A') === 'A');
  check('save register: a copy written another way (marker disagrees: put in place, older app, cleared) is itself the head; no head → the stored copy',
    headOf({ token: 'A', at: 1 }, 'S', 'K') === 'S' && headOf({ token: 'A', at: 1 }, null, 'K') === null && headOf({ token: 'A', at: 1 }, 'A', 'K') === 'A' && headOf(undefined, 'S', 'S') === 'S' && headOf(undefined, null, null) === null);
  check('save register: the first save interrupted after its claim (head at N, no mirror yet) is written when claimed again, not taken as already saved',
    claimDecision({ token: 'N', at: 1 }, null, null, null, 'N') === 'write' && claimDecision({ token: 'N', at: 1 }, 'N', 'N', 'K', 'N') === 'same'
    && claimDecision({ token: 'A', at: 1 }, 'K', 'K', 'K', 'N') === 'conflict' && claimDecision({ token: 'K', at: 1 }, 'K', 'K', 'K', 'N') === 'write' && claimDecision(undefined, null, null, null, 'N') === 'write');
  check('save tokens: equal for equal copies, different for a one-character change, null for none',
    saveToken('{"a":1}') === saveToken('{"a":1}') && saveToken('{"a":1}') !== saveToken('{"a":2}') && saveToken(JSON.stringify(kjob)) !== saveToken(JSON.stringify({ ...kjob, name: kjob.name + ' ' })) && saveToken(null) === null);

  // 8a (integration). The register holds the content it names; an interrupted save is completed, never invented
  {
    const C = '{"v":2}', O = '{"v":1}', tc = saveToken(C)!, to = saveToken(O)!;
    check('interrupted save: the register committed a copy the mirror never received (mirror written by the app) → that copy is completed',
      interruptedSave({ token: tc, at: 1, content: C }, O, to) === C);
    check('…not when the mirror is current, was written another way, was removed, or the record has no or mismatched content (older build)',
      interruptedSave({ token: tc, at: 1, content: C }, C, tc) === null && interruptedSave({ token: tc, at: 1, content: C }, O, 'other') === null
      && interruptedSave({ token: tc, at: 1, content: C }, null, null) === null && interruptedSave({ token: tc, at: 1 }, O, to) === null
      && interruptedSave({ token: to, at: 1, content: C }, O, to) === null && interruptedSave(undefined, O, to) === null);
    const gb = giveBack({ token: tc, at: 1, content: C }, tc, O);
    check('failed write: the claim is given back to the copy known before, while the head is still that claim',
      typeof gb === 'object' && gb.put.token === to && gb.put.content === O && giveBack({ token: tc, at: 1 }, tc, null) === 'delete');
    check('failed write: a later claim by another window is left alone (no unconditional reset)', giveBack({ token: 'other', at: 2, content: '{}' }, tc, O) === 'leave' && giveBack(undefined, tc, O) === 'leave');
    const l1 = nextLineage(null, to, tc);
    check('lineage: a write records its token then the copy it replaced; building on a copy keeps that copy’s chain', eq(l1, [tc, to]) && eq(nextLineage(l1, tc, 'n3'), ['n3', tc, to]));
    check('lineage: a chain that doesn’t describe the copy replaced (a race, or a copy written another way) is not inherited', eq(nextLineage(['x', 'y'], to, tc), [tc, to]) && eq(nextLineage(null, null, tc), [tc]));
    check('lineage is bounded', nextLineage(Array.from({ length: 40 }, (_, i) => `t${i}`), 't0', 'n').length === LINEAGE_MAX);
    check('a write survived when it is stored, or what is stored descends from it',
      writeSurvived(tc, null, tc) && writeSurvived('n3', ['n3', tc, to], tc));
    check('…and is lost when another window wrote over it without having seen it (the race), or the lineage doesn’t describe what is stored',
      !writeSurvived('b', ['b', to], tc) && !writeSurvived('b', [tc, to], tc) && !writeSurvived(null, null, tc));
    // RC2: rolled back to a build that writes no register or marker, used, then forward again: the copy that build
    // wrote is the truth, and the register's older record is never "completed" over it
    const O2 = JSON.stringify({ name: 'saved by the older build after a rollback' });
    check('roll back and forward: a copy written by an older build (marker not updated) is never replaced by the register’s older record',
      interruptedSave({ token: tc, at: 1, content: C }, O2, to) === null && headOf({ token: tc, at: 1, content: C }, saveToken(O2), to) === saveToken(O2));
    // RC2: drafts left by windows that stopped before their change was saved
    const none = () => false;
    const f1 = draftFates([{ key: 'a', at: 1, bases: [to], token: tc }], to, [to], none);
    check('draft: built on the stored copy, from a closed window: continued (adopted)', f1.get('a') === 'adopt');
    const f2 = draftFates([{ key: 'a', at: 1, bases: [tc, to], token: 'n3' }], tc, [tc, to], none);
    check('draft: built on a save of its own that did complete before the window stopped: still continued', f2.get('a') === 'adopt');
    const f3 = draftFates([{ key: 'a', at: 1, bases: [to], token: tc }, { key: 'b', at: 2, bases: [to], token: 'n4' }], to, [to], none);
    check('draft: two windows’ drafts on the same copy: the newest is continued, the other kept as a recovery copy', f3.get('b') === 'adopt' && f3.get('a') === 'snapshot');
    const f4 = draftFates([{ key: 'a', at: 1, bases: [to], token: tc }], 'other', ['other', to], none);
    check('draft: another window saved since it was made: kept as a recovery copy, never written over the newer copy', f4.get('a') === 'snapshot');
    const f5 = draftFates([{ key: 'a', at: 1, bases: [to], token: tc }, { key: 'b', at: 1, token: 'old' }, { key: 'c', at: 1, bases: [to], token: to }], tc, [tc, to], none);
    check('draft: already saved (stored, or an ancestor of what is stored): dropped; one from the integration build (no bases): recovery copy only',
      f5.get('a') === 'drop' && f5.get('c') === 'drop' && f5.get('b') === 'snapshot');
    const f6 = draftFates([{ key: 'a', at: 1, bases: [to], token: tc }], to, [to], (k) => k === 'a');
    check('draft: a window still open keeps its draft (left alone)', f6.get('a') === 'live');
    check('draft: a brand-new design with nothing stored yet is continued', draftFates([{ key: 'a', at: 1, bases: [null], token: tc }], null, null, none).get('a') === 'adopt');
  }

  // 8b. Opening and room provenance: scan estimates, the scan's classification, assumptions, field-verified, entered
  if ('project' in made && 'project' in out1) {
    const mp = made.project, door = (mp.openings ?? [])[0];
    const f = door?.provenance?.fields ?? {};
    check('opening provenance: a scanned door’s position and size are scan estimates, its kind and wall the scan’s, its casing and door hand assumed',
      door?.provenance?.source === 'scan' && door.provenance.application === made.record.id && ['offset', 'width', 'height', 'sill'].every((k) => f[k as keyof typeof f] === 'estimated') && f.kind === 'captured' && f.wall === 'captured' && f.trim === 'assumed' && f.door === 'assumed', JSON.stringify(door?.provenance));
    check('opening provenance: the inspector says what is still an estimate or an assumption, and that it isn’t a field measurement',
      /width.*scan estimate/.test(provenanceNote(door)) && /casing.*assumed/.test(provenanceNote(door)) && /Not a field measurement/.test(provenanceNote(door)), provenanceNote(door));
    const edited = patchOpening(patchOpening(door, { width: 32 }), { trim: { ...door.trim, flat: 2.5 } });
    check('opening provenance: a property edited by hand becomes entered; the others keep their standing; an unchanged value doesn’t',
      edited.provenance!.fields.width === 'entered' && edited.provenance!.fields.trim === 'entered' && edited.provenance!.fields.height === 'estimated' && patchOpening(door, { height: door.height }).provenance!.fields.height === 'estimated' && !/width/.test(provenanceNote(edited)));
    const hand = { id: 'o-h', name: 'Door', kind: 'door' as const, wall: 'left' as const, offset: 3, width: 30, height: 80, sill: 0, trim: { flat: 3.5 } };
    check('opening provenance: an opening drawn by hand has none and says nothing', !patchOpening(hand, { width: 31 }).provenance && provenanceNote(hand) === '');
    check('room provenance: a new room’s dimensions stand as scan estimates and its other properties are listed as assumed defaults; the record keeps each opening’s property standing',
      made.record.standing?.width === 'estimated' && made.record.standing?.height === 'estimated' && made.record.assumed?.join() === 'roomTrim,wallFinishes,floor,ceiling,lights' && made.record.openings?.[0].fields?.trim === 'assumed');
    // A new room created after an update: the earlier application stays in the history (found by the end-to-end job)
    const ns2 = prepareApplication(ws3, out1.project, { kind: 'new-room', location: A.mudroom, rev: scanRevisions(ws3, A.mudroom)[0], align: { mode: 'fit', quarter: 0 } });
    const made2 = commitApplication(ws3, out1.project, ns2, previewApplication(ns2, out1.project, defaultChoices()).action!, defaultChoices());
    check('history: creating a room after an update keeps the update’s record (both applications kept, in order)',
      'project' in made2 && made2.project.exchange!.applications!.map((x) => x.kind).join() === 'update-room,new-room' && eq(made2.project.exchange!.applications![0], out1.record), 'errors' in made2 ? made2.errors.join(' / ') : made2.project.exchange!.applications!.map((x) => x.kind).join());
    check('room provenance: an updated room’s dimensions stand as field-verified (the chosen readings) or the design’s own (kept)',
      out1.record.standing?.width === 'field-verified' && out1.record.standing?.depth === 'field-verified' && out1.record.standing?.height === 'design');

    // 8c. Release safeguards: a scan never fills in the site measurements, and its conflicts go through the same checks
    const measuredJob = { ...kjob, release: { depositDate: '', depositAmount: 0, measured: { [`${rid}|wall:back`]: 150 }, accepted: {} } } as Project;
    const mjBefore = releaseStatus(measuredJob).checks.find((c) => c.id === `${rid}|wall:back`);
    const ms = prepareApplication(ws3, measuredJob, { kind: 'update-room', location: A.kitchen, rev: krev, align: { mode: 'fit', quarter: 0 } });
    const mout = commitApplication(ws3, measuredJob, ms, previewApplication(ms, measuredJob, choices).action!, choices);
    if ('project' in mout) {
      const after = releaseStatus(mout.project).checks.find((c) => c.id === `${rid}|wall:back`);
      check('release: applying verified readings leaves the site measurements as they were; a wall that changed is flagged again (no automatic qualification)',
        mjBefore?.status === 'ok' && JSON.stringify(mout.project.release) === JSON.stringify(measuredJob.release) && after?.status === 'off' && !releaseStatus(mout.project).ready, `${mjBefore?.status} -> ${after?.status}`);
    } else check('release: the measured job applies', false, mout.errors.join(' / '));
    check('release: a scanned update leaves every measurement open on a job never measured (nothing counts as measured)',
      JSON.stringify(out1.project.release ?? null) === JSON.stringify(kjob.release ?? null) && releaseStatus(out1.project).checks.length > 0 && releaseStatus(out1.project).checks.every((c) => c.status === 'open'));
    const releasedJob = { ...kjob, release: { depositDate: '', depositAmount: 0, measured: {}, accepted: {}, released: { at: 1, fingerprint: designFingerprint(kjob) } } } as Project;
    const rs = prepareApplication(ws3, releasedJob, { kind: 'update-room', location: A.kitchen, rev: krev, align: { mode: 'fit', quarter: 0 } });
    const rout = commitApplication(ws3, releasedJob, rs, previewApplication(rs, releasedJob, choices).action!, choices);
    check('release: a job already released and then changed by a scan says it has to be released again',
      'project' in rout && releasedChanged(rout.project) && releaseStatus(rout.project).waiting.some((w) => /releasing again/.test(w)));
    // A cabinet put across the scanned door in the new room: the design checks catch it, and they hold the release back
    const across = { ...mp, cabinets: [{ ...structuredClone(kjob.cabinets[0]), id: 'c-across', wall: door.wall, offset: Math.max(0, door.offset - 2) }] } as Project;
    const flagged = designChecks(across).filter((c) => /door|opening/i.test(c.message));
    const rel = releaseStatus(across, blocking(designChecks(across), 'orders').length);
    check('release: a cabinet over a scanned (estimated) door is flagged by the existing design checks, and the new room’s measurements are open, so it can’t be released',
      flagged.length > 0 && !rel.ready && rel.checks.some((c) => c.status === 'open' && (c.room === activeRoomId(across) || !c.room)), flagged.map((c) => c.message).slice(0, 2).join(' | '));

    // 8d. Geometry, provenance and history survive export, import, duplication and recovery
    const kept = (a: Project, b: Project, label: string) => {
      const rooms = roomTabs(a).map((t) => t.id);
      const same = rooms.every((id) => roomStateDigest(a, id) === roomStateDigest(b, id)) && rooms.length === roomTabs(b).length;
      const hist = eq(a.exchange?.applications, b.exchange?.applications) && eq(a.exchange?.rooms, b.exchange?.rooms);
      const prov = eq((a.openings ?? []).map((o) => o.provenance ?? null), (b.openings ?? []).map((o) => o.provenance ?? null));
      check(`round trip, ${label}: every room’s state, the bindings, the application history and the opening provenance are kept`, same && hist && prov, `rooms ${same} history ${hist} provenance ${prov}`);
    };
    for (const [name, P] of [['new room', mp], ['updated room', out1.project]] as const) {
      const file = normalize(JSON.parse(JSON.stringify(P)));
      kept(P, file, `${name} exported to a design file and opened again`);
      const mem = new Map<string, string>();
      const kv: KV = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); } };
      takeSnapshot(P, 'Before opening another design', kv, 5);
      kept(P, normalize(snapshotProject(listSnapshots(kv)[0])), `${name} restored from a recovery copy`);
      const dup = addAlt(P, 'Copy');
      kept(P, dup, `${name} duplicated as a design alternative`);
      kept(P, switchAlt(dup, activeAltId(P)), `${name} after switching back from its duplicate`);
      const was = name === 'new room' ? ns : setup;
      const again = commitApplication(ws3, file, { ...was, generation: ws3.generation }, name === 'new room' ? npv.action! : pv.action!, name === 'new room' ? defaultChoices() : choices);
      check(`round trip, ${name}: after opening the file again the same application is still refused as already applied`, 'errors' in again && again.errors.some((e) => /already/.test(e)), 'errors' in again ? again.errors.slice(0, 3).join(' / ') : 'applied twice');
    }

    // 8e (integration). Scan estimates and provenance never satisfy a manufacturing measurement requirement
    {
      const cab = { ...structuredClone(kjob.cabinets[0]), id: 'c-beside', wall: door.wall, offset: door.offset + door.width + 6 };
      const withCabs = { ...mp, cabinets: [cab] } as Project;
      const paid = recordClientApproval({ ...withCabs, release: { depositDate: '2026-12-01', depositAmount: 5000, measured: {}, accepted: {} } } as Project, { at: 1, by: 'Avery Example', how: 'in person' });
      const st = releaseStatus(paid, blocking(designChecks(paid), 'orders').length);
      const mine = st.checks.filter((c) => c.room === activeRoomId(paid));
      const dw = mine.find((c) => c.plainId === `door:${door.id}:w`);
      check('manufacturing: the scanned room’s walls and its estimated door are measurement requirements, each still open, with the estimate only as the design value',
        !!dw && dw.design === door.width && mine.some((c) => c.kind === 'wall') && mine.every((c) => c.status === 'open') && !st.ready && st.depositInfo.ok, mine.map((c) => `${c.plainId}:${c.status}`).join(' '));
      const vouched = { ...paid, openings: (paid.openings ?? []).map((o) => o.provenance ? { ...o, provenance: { ...o.provenance, fields: Object.fromEntries(Object.keys(o.provenance.fields).map((k) => [k, 'entered'])) } } : o),
        exchange: { ...paid.exchange, applications: (paid.exchange?.applications ?? []).map((x) => ({ ...x, standing: { width: 'field-verified', depth: 'field-verified', height: 'field-verified' } })) } } as Project;
      check('manufacturing: no provenance value counts as a measurement (openings marked entered and the room field-verified still leave every check open)',
        releaseStatus(vouched).checks.filter((c) => c.room === activeRoomId(paid)).every((c) => c.status === 'open'));
      // A tape reading saved under a plain id (from when the job had one room) doesn't stand in for the scanned room's wall
      const lone = { ...withCabs, rooms: (withCabs.rooms ?? []).map((r) => ({ ...r, cabinets: (r.cabinets ?? []).filter((c) => c.wall !== door.wall), panels: (r.panels ?? []).filter((x) => x.wall !== door.wall) })) } as Project;
      const wallCheck = releaseStatus(lone).checks.find((c) => c.room === activeRoomId(lone) && c.plainId === `wall:${door.wall}`)!;
      const borrowed = releaseStatus({ ...lone, release: { depositDate: '', depositAmount: 0, measured: { [`wall:${door.wall}`]: wallCheck.design }, accepted: {} } } as Project).checks.find((c) => c.id === wallCheck.id);
      check('manufacturing: an earlier one-room tape reading under the same wall name doesn’t satisfy the scanned room’s estimated wall (it stays open)', borrowed?.status === 'open', borrowed?.status);
      const W = door.wall === 'left' ? 'right' : 'left';
      const sideOnly = { ...mp, cabinets: [{ ...cab, wall: W, offset: 6 }] } as Project;
      const kBack = releaseStatus(sideOnly).checks.find((c) => c.room === rid && c.plainId === 'wall:back');
      check('…while the original room’s own earlier reading still carries over to it as before',
        !!kBack && releaseStatus({ ...sideOnly, release: { depositDate: '', depositAmount: 0, measured: { 'wall:back': kBack.design }, accepted: {} } } as Project).checks.find((c) => c.id === kBack.id)?.status === 'ok', `${rid} ${kBack?.id}`);
      const measuredBefore = { ...kjob, release: { depositDate: '', depositAmount: 0, measured: { [`${rid}|wall:back`]: 150 }, accepted: { x: true } } } as Project;
      const s2 = prepareApplication(ws3, measuredBefore, { kind: 'new-room', location: A.mudroom, rev: scanRevisions(ws3, A.mudroom)[0], align: { mode: 'fit', quarter: 0 } });
      const nr = commitApplication(ws3, measuredBefore, s2, previewApplication(s2, measuredBefore, defaultChoices()).action!, defaultChoices());
      check('manufacturing: creating a room from a scan leaves the job’s measurements and acceptances byte for byte', 'project' in nr && JSON.stringify(nr.project.release) === JSON.stringify(measuredBefore.release));
    }

    // 8f (integration). Exact revision: an export/import round trip keeps the revision; any change makes the preview stale
    {
      const s0 = prepareApplication(ws3, kjob, { kind: 'update-room', location: A.kitchen, rev: krev, align: { mode: 'fit', quarter: 0 } });
      const p0 = previewApplication(s0, kjob, choices);
      const direct = commitApplication(ws3, kjob, s0, p0.action!, choices, { at: '2026-12-11T12:00:00Z' });
      const imported = normalize(JSON.parse(JSON.stringify(kjob)));
      const viaFile = commitApplication(ws3, imported, s0, p0.action!, choices, { at: '2026-12-11T12:00:00Z' });
      check('exact revision: a preview made before the job was exported and opened again applies to the same revision, with the same result',
        'project' in direct && 'project' in viaFile && roomStateDigest(direct.project, rid) === roomStateDigest(viaFile.project, rid) && eq(direct.record.after, viaFile.record.after));
      const touched = { ...imported, room: { ...imported.room, height: imported.room.height + 0.25 } } as Project;
      const stale = commitApplication(ws3, touched, s0, p0.action!, choices);
      check('exact revision: the same preview is refused once the opened file differs by a quarter inch', 'errors' in stale, 'project' in stale ? 'applied' : '');
      if ('project' in direct) {
        const onUndo = commitApplication(ws3, kjob, s0, p0.action!, choices);
        check('exact revision: after undo (the job object before) the preview applies again at that exact revision', 'project' in onUndo && roomStateDigest(onUndo.project, rid) === roomStateDigest(direct.project, rid));
        const re = commitApplication(ws3, normalize(JSON.parse(JSON.stringify(direct.project))), s0, p0.action!, choices);
        check('exact revision: once applied, the exported and reopened job refuses it as already applied', 'errors' in re && re.errors.some((e) => /already/.test(e)));
      }
    }

    // 8g (integration). Caches follow imported geometry, room changes and undo/redo; nothing is changed in place
    {
      const fresh = <T>(f: (q: Project) => T, q: Project) => f(JSON.parse(JSON.stringify(q)) as Project);
      const ov = (q: Project) => JSON.stringify(referenceOverlay(ws3, krev, { mode: 'fit', quarter: 0 }, q));
      const before = ov(kjob);
      const s1 = prepareApplication(ws3, kjob, { kind: 'update-room', location: A.kitchen, rev: krev, align: { mode: 'fit', quarter: 0 } });
      const applied = commitApplication(ws3, kjob, s1, previewApplication(s1, kjob, choices).action!, choices);
      if ('project' in applied) {
        const after = ov(applied.project);
        check('cache: the overlay after imported geometry is recomputed (differs, and equals a fresh computation)', after !== before && after === fresh(ov, applied.project));
        check('cache: undo (the earlier job object) gives the earlier overlay again, equal to a fresh computation; redo gives the applied one', ov(kjob) === before && before === fresh(ov, kjob) && ov(applied.project) === after);
        const moved = { ...applied.project, room: { ...applied.project.room, width: applied.project.room.width + 6 } } as Project;
        check('cache: a room change after the import recomputes again', ov(moved) !== after && ov(moved) === fresh(ov, moved));
        check('cache: an opened copy of the job (import) gives the same overlay', ov(normalize(JSON.parse(JSON.stringify(applied.project)))) === after);
        const dc = (q: Project) => JSON.stringify(designChecks(q).map((c) => c.message));
        check('cache: the design checks follow the imported room and undo/redo (each equal to a fresh computation)', dc(applied.project) === fresh(dc, applied.project) && dc(kjob) === fresh(dc, kjob) && dc(across) === fresh(dc, across) && dc(mp) === fresh(dc, mp));
      } else check('cache: the update applies', false, applied.errors.join(' / '));
      const freeze = <T>(o: T): T => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o as object)) freeze(v); } return o; };
      const ice = freeze(structuredClone(kjob));
      const inPlace = attempt(() => {
        const sx = prepareApplication(ws3, ice, { kind: 'update-room', location: A.kitchen, rev: krev, align: { mode: 'fit', quarter: 0 } });
        const ux = commitApplication(ws3, ice, sx, previewApplication(sx, ice, choices).action!, choices);
        const sn = prepareApplication(ws3, ice, { kind: 'new-room', location: A.mudroom, rev: scanRevisions(ws3, A.mudroom)[0], align: { mode: 'fit', quarter: 0 } });
        const nx = commitApplication(ws3, ice, sn, previewApplication(sn, ice, defaultChoices()).action!, defaultChoices());
        if (!('project' in ux) || !('project' in nx)) throw new Error('not applied');
        const fz = freeze(nx.project);
        designChecks(fz); releaseStatus(fz); referenceOverlay(ws3, krev, { mode: 'fit', quarter: 0 }, ice);
        patchOpening(fz.openings![0], { width: 30 });
        return true;
      });
      check('immutability: applying, creating a room, checking, releasing, overlays and opening edits never change a job object in place (deep-frozen inputs)', inPlace.ok, inPlace.ok ? '' : inPlace.error);
    }
  }
  void jobRoomsDigest;
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
