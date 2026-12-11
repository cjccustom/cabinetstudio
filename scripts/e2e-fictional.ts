// CS-660 consolidation: one isolated, fictional job carried from the first consultation to manufacturing
// output, through the same modules the app uses (no browser, no network, no live services, nothing real).
//   consultation → scan intake (Codex's workspace format) → verified measurements → room conversion (an
//   existing room updated from verified readings, and a new room created from a scan) → cabinetry design →
//   estimate → drawings → manufacturing output → release, which stays closed until the site measurements,
//   the deposit and the client's approval are recorded as their own separate decisions.
// The client, the address and the readings are invented. Outputs go to review-build/e2e-fictional/ (not
// committed); a deterministic summary goes to docs/development/evidence/e2e-fictional-summary.json.
import { execFileSync } from 'child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join, relative, resolve } from 'path';
import { cabinetFromPreset, presets, sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { openWorkspace, type ExchangeFile } from '../src/exchange/port';
import { bindRoom, type Registry } from '../src/model/exchange';
import { activeRoomId, roomProjects, roomTabs, switchRoom } from '../src/model/rooms';
import { scanRevisions } from '../src/exchange/reference';
import { commitApplication, defaultChoices, prepareApplication, previewApplication } from '../src/exchange/apply';
import { roomStateDigest } from '../src/exchange/roomState';
import { newVisit, visitsDoc } from '../src/model/meeting';
import { priceQuote } from '../src/model/quote';
import { buildParts } from '../src/model/parts';
import { resolveEnds } from '../src/model/layout';
import { cutStock, defaultCutlist, optimizerParts } from '../src/model/cutlist';
import { optimize } from '../src/model/optimizer';
import { hardwareOrder } from '../src/model/hardware';
import { eagleRequests, requestText } from '../src/model/eagleRequest';
import { blocking, designChecks } from '../src/model/validate';
import { customerSet, drawingsOf, installSet, setDocument, sheetCss, shopSet } from '../src/drawings/sheets';
import { jobFieldChecks, recordClientApproval, releaseStatus } from '../src/model/release';
import { designFingerprint } from '../src/model/revisions';
import { provenanceNote } from '../src/model/openingProvenance';
import type { MeasurementChoice } from '../vendor/mobile-exchange/scan-to-design/room-application.mjs';
import type { Cabinet, Project, WallId } from '../src/model/types';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail ? ` (${detail})` : ''}`); };
const OUT = resolve('review-build/e2e-fictional');
mkdirSync(join(OUT, 'drawings'), { recursive: true });
const csv = (rows: unknown[][]) => rows.map((r) => r.map((v) => { const s = v == null ? '' : typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n') + '\n';
const put = (name: string, data: string) => writeFileSync(join(OUT, name), data);
const AT = '2026-12-11T15:00:00Z';

// 0. The synthetic exchange folder, made "on the Mac" with Codex's workspace.mjs (fictional captures and readings)
const fx = resolve('node_modules/.cache/e2e-fixture');
execFileSync(process.execPath, ['scripts/exchange/make-workspace.mjs', fx]);
const expected = JSON.parse(readFileSync(join(fx, 'expected.json'), 'utf8'));
const A = expected.applying;
const pick = (dir: string): ExchangeFile[] => {
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
  const name = dir.split('/').pop()!;
  return walk(dir).map((f) => ({ path: `${name}/${relative(dir, f)}`, bytes: new Uint8Array(readFileSync(f)) }));
};

// 1. Consultation: a fictional client and the first site visit
let job = normalize({ ...sampleProject(), projectId: expected.projectID } as Project);
job = {
  ...job, name: 'Fictional end-to-end job: kitchen and mudroom', roomName: 'Kitchen',
  room: { width: 150, depth: 120, height: 96 }, cabinets: [], openings: [], panels: [],
  client: {
    ...(job.client ?? {}), first: 'Avery', last: 'Example', partner: '', location: 'Exampleton', address: '1 Sample Way, Exampleton', phone: '555-0100', phone2: '', email: 'avery@example.invalid',
    source: 'Fictional', scope: 'Kitchen base run and a mudroom bench with lockers', notes: 'Fictional record for the end-to-end check.', measurements: [], todos: [], metOn: '2026-12-01',
    visits: [{ ...newVisit('visit-e2e'), at: Date.parse('2026-12-01T14:00:00Z'), notes: 'Kitchen: base run on the back wall, sink centered. Mudroom off the side door: bench and two lockers.', site: { level: { state: 'ok' } }, utilities: [{ id: 'u1', kind: 'water', wall: 'back', offset: 48, height: 18 } as never] }],
  } as Project['client'],
};
check('consultation: a fictional client and a site visit with notes and a utility are on the job', (job.client?.visits?.length ?? 0) === 1 && visitsDoc(job.client!.visits).length > 0);

// 2. Scan intake: the exchange folder opens cleanly and the kitchen is bound to its scanned location
const ws = openWorkspace('Scan-to-design exchange', pick(A.root));
check('scan intake: the exchange folder opens with no problems', !ws.problems.length, ws.problems.join(' / '));
const reg = { projectID: ws.projectID, authority: 'cabinet-studio.desktop', locations: ws.locations } as Registry;
job = { ...job, roomId: 'room-kitchen-e2e' };
const bound = bindRoom(job, activeRoomId(job), reg, ws.locations.find((r) => JSON.stringify(r.location) === JSON.stringify(A.kitchen))!, AT);
if ('error' in bound) throw new Error(bound.error);
job = bound.project;
check('scan intake: the kitchen is bound to the scanned kitchen location under its permanent id', !!job.exchange?.rooms['room-kitchen-e2e']);

// 3. Verified measurements: compare the scan with the field readings and decide each dimension explicitly
const krev = scanRevisions(ws, A.kitchen).find((r) => r.revisionID === 'scan-kitchen-b-r1')!;
const ks = prepareApplication(ws, job, { kind: 'update-room', location: A.kitchen, rev: krev, align: { mode: 'fit', quarter: 0 } });
check('verified measurements: the capture is representable and its four readings are compared', !ks.reasons.length && ks.observations.length === 4, ks.reasons.join(' / '));
const row = (s: string) => ks.comparison!.rows.find((r) => r.subject === s)!;
const choices: MeasurementChoice[] = [
  { subject: 'width', action: 'use-verified', observationID: row('width').field.find((f) => f.instrument === 'tape')!.id, reason: 'Tape at counter height (fictional)' },
  { subject: 'depth', action: 'use-verified', observationID: row('depth').field.find((f) => f.instrument === 'laser')!.id, reason: 'Verified laser reading (fictional)' },
  { subject: 'height', action: 'keep-design' },
];
const kpv = previewApplication(ks, job, choices);
check('verified measurements: with every decision explicit, the preview is ready', kpv.ready, kpv.error ?? '');

// 4. Room conversion: update the kitchen, then create the mudroom from its scan
const k = commitApplication(ws, job, ks, kpv.action!, choices, { at: AT });
if ('errors' in k) throw new Error(k.errors.join(' / '));
job = k.project;
check('room conversion: the kitchen takes the verified width and depth; the height is the design’s', job.room.width === 157.5 && job.room.depth === 118 && job.room.height === 96 && k.record.standing?.width === 'field-verified');
const mrev = scanRevisions(ws, A.mudroom)[0];
const ms = prepareApplication(ws, job, { kind: 'new-room', location: A.mudroom, rev: mrev, align: { mode: 'fit', quarter: 0 } });
const mpv = previewApplication(ms, job, defaultChoices());
const m = commitApplication(ws, job, ms, mpv.action!, defaultChoices(), { at: AT });
if ('errors' in m) throw new Error(m.errors.join(' / '));
job = m.project;
const mudId = activeRoomId(job);
const door = (job.openings ?? [])[0];
check('room conversion: the mudroom is created from the scan, bound, with its door; its size and the door’s are scan estimates, the casing assumed',
  job.roomName === 'Mudroom' && !!door && door.provenance?.fields.width === 'estimated' && door.provenance?.fields.trim === 'assumed' && m.record.standing?.width === 'estimated' && /Not a field measurement/.test(provenanceNote(door)));

// 5. Cabinetry design in both rooms (after the conversion, so nothing has to move)
const place = (list: [string, WallId, number][]): Cabinet[] => { const cabs: Cabinet[] = []; for (const [id, wall, off] of list) cabs.push(cabinetFromPreset(presets.find((x) => x.id === id)!, wall, off, cabs)); return cabs; };
const benchWall: WallId = door.wall === 'back' ? 'left' : 'back';
job = { ...job, cabinets: place([['locker', benchWall, 0], ['bench', benchWall, 18], ['locker', benchWall, 66]]) };
job = switchRoom(job, 'room-kitchen-e2e');
job = { ...job, cabinets: place([['base-3dr', 'back', 0], ['base-1dr2', 'back', 18], ['base-sink', 'back', 48], ['base-1dr2', 'back', 84], ['base-3dr', 'back', 114]]) };
const rooms = roomProjects(job).filter((r) => r.cabinets.length);
check('cabinetry: five kitchen base cabinets and a mudroom bench between two lockers are placed', rooms.length === 2 && rooms.reduce((t, r) => t + r.cabinets.length, 0) === 8);
const blocks = blocking(designChecks(job), 'orders');
check('cabinetry: no design problem blocks ordering', blocks.length === 0, blocks.map((b) => b.message).slice(0, 2).join(' | '));

// 6. Estimate
const q = priceQuote(job);
put('estimate.json', JSON.stringify({ note: 'Fictional job. Selling price and internal cost kept apart.', sellingPrice: q.total, manufacturingCost: q.cost, materialCost: q.materialCost, shopHours: q.shopHours, installHours: q.installHours, groups: q.groups }, null, 2));
check('estimate: priced, with a selling price above the internal manufacturing cost and both rooms’ cabinets counted', q.total > 0 && q.cost > 0 && q.total > q.cost && q.shopHours > 0);

// 7. Drawings: customer, shop and install sets for each room
let sheets = 0;
for (const r of rooms) for (const [kind, fn] of [['customer', customerSet], ['shop', shopSet], ['install', installSet]] as const) {
  const d = drawingsOf(r);
  const html = setDocument(`Fictional job, ${r.roomName}: ${kind} set`, fn(r, d), d.paper).replace('</head>', `<style>${sheetCss}</style></head>`);
  writeFileSync(join(OUT, 'drawings', `${r.roomName}-${kind}-set.html`), html);
  if (html.length > 2000 && /<svg/.test(html)) sheets++;
}
check('drawings: customer, shop and install sets made for both rooms', sheets === 6, `${sheets} of 6`);

// 8. Manufacturing output: components, cut list on sheets, hardware, door order
const comps = rooms.flatMap((r) => r.cabinets.flatMap((c) => buildParts(c, r.settings, resolveEnds(r.room, r.cabinets, c)).map((x) => [r.roomName, c.name, x.name, x.material, x.length, x.width, x.thickness])));
put('components.csv', csv([['Room', 'Cabinet', 'Part', 'Material', 'Length', 'Width', 'Thickness'], ...comps]));
let unplaced = 0, sheetCount = 0;
const cut: unknown[][] = [['Room', 'Label', 'Material', 'Length', 'Width']];
for (const r of rooms) {
  const data = r.cutlist ?? defaultCutlist(r);
  const parts = optimizerParts(r, data);
  for (const x of parts) cut.push([r.roomName, x.label, x.material, x.length, x.width]);
  for (const mres of optimize(parts, cutStock(r, data, parts), data.options)) { sheetCount += mres.sheets.length; unplaced += mres.unplaced.length; }
}
put('cutlist.csv', csv(cut));
const hw = hardwareOrder(job);
put('hardware.csv', csv([['Group', 'Part', 'Qty'], ...hw.lines.map((l) => [l.group, l.part.part, l.qty])]));
// Doors and drawer fronts from the outside supplier: the order requests the app writes
const doors = eagleRequests(job);
put('front-requests.txt', doors.map((r) => requestText(job.name, r)).join('\n\n---\n\n'));
check('manufacturing: components and a cut list for every cabinet, all parts placed on sheets', comps.length > 40 && cut.length > 20 && sheetCount > 0 && unplaced === 0, `${comps.length} components, ${sheetCount} sheets, ${unplaced} unplaced`);
check('manufacturing: a hardware order with no problems, and the door-and-front supplier requests', hw.lines.length > 0 && hw.problems.length === 0 && doors.length > 0, `${hw.lines.length} hardware lines, ${doors.length} requests; ${hw.problems.join(' | ')}`);

// 9. Release: closed until the site measurements, deposit and approval are recorded, each as its own decision
const before = releaseStatus(job, blocks.length);
check('release: not ready from the scan alone; every site measurement is open (scan estimates and verified readings never count)', !before.ready && before.checks.length > 0 && before.checks.every((c) => c.status === 'open'), before.waiting.join('; '));
const measured = Object.fromEntries(jobFieldChecks(job).map((c) => [c.id, c.design]));
let released: Project = { ...job, release: { depositDate: '2026-12-10', depositAmount: 1000, measured, accepted: {} } };
released = recordClientApproval(released, { at: Date.parse('2026-12-10T16:00:00Z'), by: 'Avery Example (fictional)', how: 'in person', document: 'Fictional drawing set' });
const after = releaseStatus(released, blocking(designChecks(released), 'orders').length);
check('release: ready once the site measurements (entered separately), the deposit and the client’s approval are recorded', after.ready, after.waiting.join('; '));
put('project.json', JSON.stringify(released, null, 2));

// The summary: deterministic (no times), for review
const summary = {
  note: 'Fictional end-to-end job (CS-660). Everything here is invented; produced by npm run check:e2e.',
  rooms: roomTabs(released).map((t) => { const r = roomProjects(released).find((x) => x.roomId === t.id)!; return { name: t.name, size: [r.room.width, r.room.depth, r.room.height].map((v) => Math.round(v * 1000) / 1000), cabinets: r.cabinets.length, openings: (r.openings ?? []).length, state: roomStateDigest(released, t.id) }; }),
  applications: released.exchange!.applications!.map((a) => ({ kind: a.kind, standing: a.standing, decisions: a.decisions.map((d) => `${d.subject}:${d.action}`), assumed: a.assumed ?? [] })),
  estimate: { sellingPrice: Math.round(q.total * 100) / 100, manufacturingCost: Math.round(q.cost * 100) / 100, shopHours: Math.round(q.shopHours * 100) / 100 },
  manufacturing: { components: comps.length, cutParts: cut.length - 1, sheets: sheetCount, hardwareLines: hw.lines.length, doors: doors.length },
  drawingSets: sheets,
  release: { fromScanAlone: before.waiting, afterSeparateDecisions: after.ready, fingerprint: designFingerprint(released) },
  mudroomDoorProvenance: door.provenance?.fields,
};
put('summary.json', JSON.stringify(summary, null, 2));
// The committed copy leaves out what depends on generated ids (state digests, the fingerprint), so it only changes when an outcome does
const stable = { ...summary, rooms: summary.rooms.map(({ state: _s, ...r }) => r), release: { fromScanAlone: before.waiting, afterSeparateDecisions: after.ready } };
writeFileSync(resolve('docs/development/evidence/e2e-fictional-summary.json'), JSON.stringify(stable, null, 2) + '\n');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
