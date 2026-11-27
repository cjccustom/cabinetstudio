// Regression tests from the reliability audit (phase 1): each builds a configuration that used to slip
// through on the sample kitchen and checks it's now caught. Run with `npx tsx scripts/check-audit.ts`.
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { cncLayouts, cncOf, nestGap, partOps, sheetOps } from '../src/model/cnc';
import { camOf, closestGap, machineChecks, sheetGcode } from '../src/model/toolpath';
import { readGcode } from '../src/model/gcode';
import { jobFieldChecks, releaseStatus } from '../src/model/release';
import { addRoom, jobRooms, switchRoom } from '../src/model/rooms';
import { hardwareOrder } from '../src/model/hardware';
import { estimateMaterials, priceQuote, priceStatus, quoteOf } from '../src/model/quote';
import { designFingerprint, revChanges, revSnapshot } from '../src/model/revisions';
import { blocking, cabinetChecks, designChecks } from '../src/model/validate';
import type { Cabinet, Project } from '../src/model/types';
import { saveJobFiles, SaveConflict } from '../src/jobFiles';
import { fileRev, setDropboxStub } from '../src/dropbox';
import { fromNewerApp, SCHEMA_VERSION } from '../src/model/schema';
import { listSnapshots, takeSnapshot, type KV } from '../src/snapshots';
import { restorePlan, shopBackup, useShop } from '../src/shop/shop';
import { dbxReadRevision, dbxRevisions, dbxSaveText } from '../portal/src/dbx';
import worker from '../portal/src/worker';

let failed = 0, passed = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  if (got !== want) { failed++; console.log(`FAIL ${label}: got ${String(got)}, want ${String(want)}`); } else passed++;
};
const base = () => normalize(sampleProject());
const withCab = (p: Project, name: string, patch: (c: Cabinet) => Cabinet): Project => ({ ...p, cabinets: p.cabinets.map((c) => (c.name === name ? patch(structuredClone(c)) : c)) });
const cab = (p: Project, name: string) => p.cabinets.find((c) => c.name === name)!;
const blocksOn = (p: Project, name: string) => cabinetChecks(p, cab(p, name)).filter((x) => x.level === 'block');

const b = base();
const B = b.cabinets.find((c) => c.kind === 'base' && c.rows.length >= 2)!.name;
const W = b.cabinets.find((c) => c.kind === 'wall')!.name;

// 1. Cabinet model checks
eq('sample kitchen: nothing blocks', blocking(designChecks(b), 'cnc').length, 0);
{
  const p = withCab(b, B, (c) => ({ ...c, rows: c.rows.map((r, i) => (i === 0 ? { ...r, height: 40 } : { ...r, height: undefined })) }));
  eq('1a fixed row taller than the cabinet blocks', blocksOn(p, B).length > 0, true);
  eq('1a ... and holds back the orders', blocking(designChecks(p), 'orders').length > 0, true);
}
{
  const p = withCab(b, B, (c) => ({ ...c, rows: c.rows.map((r) => ({ ...r, height: 30 })) }));
  eq('1b fixed rows overflowing block', blocksOn(p, B).some((x) => /more than the cabinet/.test(x.message)), true);
}
{
  const p = withCab(b, W, (c) => ({ ...c, scribeLeft: c.width / 2, scribeRight: c.width / 2 }));
  eq('1c scribes wider than the cabinet block', blocksOn(p, W).some((x) => /openings come to|comes out/.test(x.message)), true);
}
{
  const p = withCab(b, W, (c) => ({ ...c, width: 2 }));
  eq('1d 2" cabinet with negative rails blocks', blocksOn(p, W).some((x) => /too small to cut|comes out/.test(x.message)), true);
}
{
  const p = { ...b, settings: { ...b.settings, dadoDepth: 1 } };
  eq('1e dado through the side blocks the CNC, not the orders', [blocking(designChecks(p), 'cnc').length > 0, blocking(designChecks(p), 'orders').length].join(), 'true,0');
}

// 2. Production release
{
  const fresh = releaseStatus(b).checks;
  const measured = Object.fromEntries(fresh.map((c) => [c.id, c.design]));
  eq('2a deposit date with $0 waits', releaseStatus({ ...b, release: { depositDate: '2026-11-01', depositAmount: 0, measured } }).deposit, false);
  eq('2a deposit date with an amount clears', releaseStatus({ ...b, release: { depositDate: '2026-11-01', depositAmount: 5000, measured } }).deposit, true);
  const id = fresh[0].id;
  const okd = { depositDate: '2026-11-01', depositAmount: 5000, measured: { ...measured, [id]: fresh[0].design + 1 }, accepted: { [id]: { measured: fresh[0].design + 1, design: fresh[0].design, at: 1 } } };
  eq('2b OK given at +1"', releaseStatus({ ...b, release: okd }).checks.find((c) => c.id === id)!.status, 'accepted');
  eq('2b re-measured at +6": OK lapses', releaseStatus({ ...b, release: { ...okd, measured: { ...okd.measured, [id]: fresh[0].design + 6 } } }).checks.find((c) => c.id === id)!.status, 'off');
  eq('2c design problems hold the release', releaseStatus({ ...b, release: { depositDate: '2026-11-01', depositAmount: 5000, measured } }, 1).ready, false);
  // Released, then changed
  const rel = { ...b, release: { depositDate: '2026-11-01', depositAmount: 5000, measured, released: { at: 1, fingerprint: designFingerprint(b) } } };
  eq('2d released and unchanged is ready', releaseStatus(rel).ready, true);
  const edited = withCab(rel, W, (c) => ({ ...c, width: c.width + 1 }));
  eq('2d design changed after release waits', releaseStatus(edited).waiting.some((w) => /releasing again/.test(w)), true);
}

// 3. CNC
{
  const p = base();
  const cnc = cncOf(p.cutlist!);
  const ops = partOps(p, cnc);
  const big = camOf({ tools: [
    { slot: 1, name: '1/2" compression', dia: 0.5, job: 'profile', rpm: 18000, feed: 300, plunge: 80, stepdown: 0.8 },
    { slot: 2, name: '1/4" downcut', dia: 0.25, job: 'pocket', rpm: 18000, feed: 200, plunge: 60, stepdown: 0.25, stepover: 0.45 },
    { slot: 3, name: '5 mm drill', dia: 5 / 25.4, job: 'drill', rpm: 6000, feed: 60, plunge: 60, stepdown: 1 },
  ] });
  eq('3a nest gap follows the bigger bit', nestGap(cnc, 0.5), 0.5);
  const old = cncLayouts(p)[0].sheets[0];
  const g0 = sheetGcode(old, ops, cnc, big);
  eq('3a sheet laid out for 3/8" blocks a 1/2" bit', [g0.ok, g0.program.blocking.some((x) => /closer than/.test(x))].join(), 'false,true');
  const laid = cncLayouts(p, p.cutlist, 0.5)[0].sheets[0];
  eq('3a laid out for the 1/2" bit: parts at least 1/2" apart', closestGap(laid) >= 0.5 - 1e-6, true);
  eq('3a ... and the program is cleared', sheetGcode(laid, ops, cnc, big).ok, true);
  const def = sheetGcode(old, ops, cnc, camOf());
  eq('3a default tools on the default layout: cleared', [def.ok, def.program.blocking.join(' ')].join('|'), 'true|');

  // 3b missing tools block
  const pocketOnly = camOf({ tools: [{ slot: 2, name: '1/4" downcut', dia: 0.25, job: 'pocket', rpm: 18000, feed: 200, plunge: 60, stepdown: 0.25 }] });
  const g1 = sheetGcode(old, ops, cnc, pocketOnly);
  eq('3b no profiling bit or drill blocks', [g1.ok, g1.program.blocking.some((x) => /profiling bit/.test(x)), g1.program.blocking.some((x) => /drill/.test(x))].join(), 'false,true,true');

  // 3c a turned part keeps its hand: a true rotation, not a mirror
  const pl = old.placed.find((x) => ops.has(x.part.id))!;
  const own = ops.get(pl.part.id)!.find((o) => o.kind === 'outline')!;
  const turned = sheetOps({ ...old, placed: [{ ...pl, rotated: true, l: pl.w, w: pl.l }] }, ops)[0].ops.find((o) => o.kind === 'outline')!;
  const area = (pts: [number, number][]) => pts.reduce((s, q, i) => { const r = pts[(i + 1) % pts.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;
  if (own.kind === 'outline' && turned.kind === 'outline') {
    eq('3c turned outline keeps its winding (not mirrored)', Math.sign(area(own.pts)) === Math.sign(area(turned.pts)), true);
    const ys = turned.pts.map((q) => q[1]), xs = turned.pts.map((q) => q[0]);
    eq('3c turned part stays in its footprint', Math.min(...xs) >= pl.x - 1e-6 && Math.max(...xs) <= pl.x + pl.part.width + 1e-6 && Math.min(...ys) >= pl.y - 1e-6 && Math.max(...ys) <= pl.y + pl.part.length + 1e-6, true);
  }

  // 3d a dado deeper than the plywood blocks
  const deep = { ...p, settings: { ...p.settings, dadoDepth: 1 } };
  const g2 = sheetGcode(cncLayouts(deep)[0].sheets[0], partOps(deep, cncOf(deep.cutlist!)), cncOf(deep.cutlist!), camOf());
  eq('3d 1" dado in 3/4" ply blocks', [g2.ok, g2.program.blocking.some((x) => /deep in/.test(x))].join(), 'false,true');
  eq('3d preflight reads the program back (depth past the limit)', g2.program.blocking.some((x) => /past the .* limit/.test(x)), true);
  eq('3d default program stays above the through depth', readGcode(def.text, 'mm').bounds.z0 >= -(0.75 + 1 / 64) * 25.4 - 0.01, true);
}

// 4. Pricing
{
  const p = base();
  const mats = estimateMaterials(p, quoteOf(p));
  eq('4a hinges priced from the list are verified', priceStatus(mats.find((m) => /^Hinges/.test(m.label))!), 'verified');
  const pulls = mats.find((m) => m.label === 'Pulls & knobs');
  eq('4b pulls & knobs shown as excluded, not forgotten', pulls ? `${priceStatus(pulls)} ${pulls.cost}` : 'none', 'excluded 0');
  const total = priceQuote(p).total;
  eq('4b the pulls line leaves the total alone', priceQuote(p).total, total);
  const sheetsLine = mats.find((m) => / sheets$/.test(m.label))!;
  eq('4c sheet goods priced: verified', priceStatus(sheetsLine), 'verified');
  // A second stock size with no price: the material is partly priced, and now says so
  const data = p.cutlist!;
  const mat = sheetsLine.label.replace(/ sheets$/, '');
  const odd = { ...p, cutlist: { ...data, stock: [...data.stock.filter((s) => s.material !== mat), { id: 'x1', label: 'Priced', material: mat, length: 96, width: 48, qty: 1, price: 60 }, { id: 'x2', label: 'Unpriced', material: mat, length: 96, width: 48, qty: null, price: 0 }] } };
  const partly = estimateMaterials(odd, quoteOf(odd)).find((m) => m.label === sheetsLine.label)!;
  eq('4c one stock size unpriced: the line is missing', !!partly.missing && partly.cost > 0, true);
  const ex = { ...p, quote: { ...quoteOf(p), excludedLines: { [`cabinets|${sheetsLine.label}`]: 'Customer supplies' } } };
  const exl = priceQuote(ex).materials.find((m) => m.label === sheetsLine.label)!;
  eq('4d a line you leave out is $0, excluded, not missing', `${priceStatus(exl)} ${exl.cost} ${exl.excluded}`, 'excluded 0 Customer supplies');
}

// 5. Hardware
{
  const ff = { ...base() };
  ff.settings = { ...ff.settings, doorMount: 'overlay' as Project['settings']['doorMount'], hingeType: 'clipTop' as Project['settings']['hingeType'] };
  const h = hardwareOrder(ff);
  eq('5a the plate check is a note, not a missing price', [h.problems.some((x) => /check the plate/.test(x.text)), h.notes.some((x) => /check the plate/.test(x.text))].join(), 'false,true');
  const fl = { ...ff, settings: { ...ff.settings, construction: 'frameless' as Project['settings']['construction'] } };
  const hf = hardwareOrder(fl);
  eq('5b frameless gets no face frame plates', hf.lines.some((l) => l.part.part === '175H6000'), false);
  eq('5b frameless gets the 0 mm wing plate', hf.lines.some((l) => l.part.part === '173H7100'), true);
}

// 6. Revisions by permanent id
{
  const p = base();
  const snap = revSnapshot(p);
  const renamed = withCab(p, W, (c) => ({ ...c, name: `${c.name}X` }));
  eq('6a a rename reads as a rename', revChanges(snap, renamed).lines.join(' | '), `${W} renamed ${W}X`);
  const wid = cab(p, W).id;
  const dup = { ...p, cabinets: p.cabinets.map((c) => (c.id === wid ? { ...c, name: B } : c)) };
  const s2 = revSnapshot(dup);
  const wider = { ...dup, cabinets: dup.cabinets.map((c) => (c.id === wid ? { ...c, width: c.width + 3 } : c)) };
  const ch = revChanges(s2, wider).lines;
  eq('6b two cabinets with one tag: only the changed one listed', ch.length === 1 && /width/.test(ch[0]) && !/height|depth/.test(ch[0]), true);
  // Older snapshots keyed by tag still compare
  const legacy = Object.fromEntries(Object.entries(snap).map(([k, v]) => (k.startsWith('#') ? [(JSON.parse(v) as Cabinet).name, v] : [k, v])));
  eq('6c a snapshot from before still compares', revChanges(legacy, p).lines.length, 0);
  eq('6d fingerprint ignores prices', designFingerprint({ ...p, quote: { ...quoteOf(p), multiplier: 9 } }), designFingerprint(p));
  eq('6d fingerprint sees a size change', designFingerprint(withCab(p, W, (c) => ({ ...c, width: c.width + 1 }))) !== designFingerprint(p), true);
}

// A. Several rooms: one fingerprint and one set of field checks for the whole job
{
  const one = base();
  const two = addRoom(one, 'Pantry');                       // the pantry is on screen, the kitchen packed away
  const withCab2 = { ...two, cabinets: [{ ...structuredClone(one.cabinets.find((c) => c.kind === 'base')!), id: 'pantry-b1', name: 'P1', offset: 0, wall: 'back' as const }] };
  const kitchenOnScreen = switchRoom(withCab2, jobRooms(withCab2).find((r) => r.name !== 'Pantry')!.id);
  eq('A1 switching rooms keeps the fingerprint', designFingerprint(withCab2), designFingerprint(kitchenOnScreen));
  eq('A1 one-room fingerprint is as it was', designFingerprint(one), designFingerprint({ ...one }));
  const pantryEdited = { ...kitchenOnScreen, rooms: kitchenOnScreen.rooms!.map((r) => (r.name === 'Pantry' ? { ...r, cabinets: r.cabinets!.map((c) => ({ ...c, width: c.width + 1 })) } : r)) };
  eq('A1 editing a room not on screen changes the fingerprint', designFingerprint(pantryEdited) !== designFingerprint(kitchenOnScreen), true);
  // Field checks: both rooms, ids unique, the same whichever is on screen
  const ids = jobFieldChecks(kitchenOnScreen).map((c) => c.id);
  eq('A2 field checks cover both rooms', jobFieldChecks(kitchenOnScreen).some((c) => /^Pantry: /.test(c.label)) && jobFieldChecks(kitchenOnScreen).some((c) => !/^Pantry: /.test(c.label)), true);
  eq('A2 field check ids are unique', new Set(ids).size, ids.length);
  eq('A2 same checks whichever room is on screen', [...ids].sort().join(), jobFieldChecks(withCab2).map((c) => c.id).sort().join());
  // Releasing covers every room: a measurement taken in one room doesn't clear the other's
  const allMeasured = Object.fromEntries(jobFieldChecks(kitchenOnScreen).map((c) => [c.id, c.design]));
  const rel = { depositDate: '2026-11-01', depositAmount: 5000, measured: allMeasured };
  eq('A3 every room measured: ready', releaseStatus({ ...kitchenOnScreen, release: rel }).ready, true);
  const pantryBack = jobFieldChecks(kitchenOnScreen).find((c) => /^Pantry: Back wall/.test(c.label))!.id;
  const { [pantryBack]: _gone, ...lessOne } = allMeasured;
  eq('A3 one room\'s wall unmeasured: waits', releaseStatus({ ...kitchenOnScreen, release: { ...rel, measured: lessOne } }).ready, false);
  // A plain back-wall measurement from before rooms were split belongs to neither room
  const legacy = { ...rel, measured: { ...lessOne, 'wall:back': 156 } };
  eq('A3 ambiguous measurement from before isn\'t carried over', releaseStatus({ ...kitchenOnScreen, release: legacy }).ready, false);
  // Released, then a room not on screen edited: release again
  const released = { ...kitchenOnScreen, release: { ...rel, released: { at: 1, fingerprint: designFingerprint(kitchenOnScreen) } } };
  eq('A4 released job ready', releaseStatus(released).ready, true);
  const after = { ...released, rooms: pantryEdited.rooms };
  eq('A4 edit in another room asks for a release again', releaseStatus(after).waiting.some((w) => /releasing again/.test(w)), true);
}

// A. G-code reader: every mode handled or named
{
  const inc = readGcode('G21\nG90\nG0X10Y10Z5\nG91\nG0X5Y5\nG90\n', 'mm');
  eq('A5 incremental moves add up', inc.segs[1].b.slice(0, 2).join(), '15,15');
  const units = readGcode('G21\nG0X25.4Y0Z5\nG20\nG0X2\n', 'mm');
  eq('A5 a units change partway is converted and named', [units.segs[1].b[0], units.warnings.some((w) => /units change/.test(w))].join(), '50.8,true');
  const inch = readGcode('G20\nG0X1Y1Z1\n', 'mm');
  eq('A5 units set before any move are the program\'s', inch.units, 'in');
  const odd = readGcode('G21\nM3S18000\nG1X10F1000\nG2X20Y0I5J0\nG41D1\nG55\nG53G0Z0\nG81X1Y1Z-5R2\nG99\nG28Z0\n', 'mm');
  for (const [code, re] of [['G2 arc', /arc/], ['G41 comp', /compensation/], ['G55 offset', /work offset/], ['G53 machine', /machine coordinates/], ['G81 cycle', /canned cycle/], ['unknown G99', /G99/], ['G28 reference', /reference/]] as const) eq(`A5 ${code} named`, odd.warnings.some((w) => re.test(w)), true);
  const p = base();
  const g = sheetGcode(cncLayouts(p)[0].sheets[0], partOps(p, cncOf(p.cutlist!)), cncOf(p.cutlist!), camOf());
  eq('A5 our own programs read with no warnings', readGcode(g.text, 'mm').warnings.length, 0);
  // Numbers in the settings
  const cnc = cncOf(p.cutlist!);
  eq('A6 default settings pass', machineChecks(cnc, camOf()).blocking.length, 0);
  eq('A6 NaN feed blocks', machineChecks(cnc, camOf({ tools: [{ ...camOf().tools[0], feed: NaN }] })).blocking.length > 0, true);
  eq('A6 repeated tool pocket blocks', machineChecks(cnc, camOf({ tools: [camOf().tools[0], { ...camOf().tools[1], slot: 1 }] })).blocking.some((x) => /used twice/.test(x)), true);
  eq('A6 negative safe height blocks', machineChecks(cnc, { ...camOf(), safeZ: -1 }).blocking.length > 0, true);
  eq('A6 through cut of 1/2" blocks', machineChecks({ ...cnc, through: 0.5 }, camOf()).blocking.length > 0, true);
  const sh = cncLayouts(p)[0].sheets[0];
  eq('A6 sheet bigger than the bed blocks', sheetGcode(sh, partOps(p, cnc), cnc, { ...camOf(), bed: { x: 60, y: 48 } }).program.blocking.some((x) => /cutting area/.test(x)), true);
  eq('A6 sheet within the bed passes', sheetGcode(sh, partOps(p, cnc), cnc, { ...camOf(), bed: { x: 120, y: 60 } }).ok, true);
  const noOutline = new Map(partOps(p, cnc));
  const first = sh.placed[0].part.id;
  noOutline.set(first, [{ kind: 'drill', at: [2, 2], dia: 0.2, depth: 0.375, what: 'shelf pin' }]);
  eq('A6 a part with nothing to cut it free blocks', sheetGcode(sh, noOutline, cnc, camOf()).program.blocking.some((x) => /no outline/.test(x)), true);
}

// B. Saving: the design first, partial failures said, other devices' saves not overwritten unasked
await (async () => {
  const p = { ...base(), dropbox: { id: 'id:x', path: '/Jobs/Test, Sample', stage: 'quote' as const, rev: 'r1' } };
  const files = ['design.json', 'info.md', 'quote.html'].map((name) => ({ name, content: () => name }));
  const run = async (opts: { failOn?: string; remote?: string | null; force?: boolean; known?: string }) => {
    const wrote: string[] = [];
    const proj = { ...p, dropbox: { ...p.dropbox, rev: opts.known } };
    let remote = opts.remote === undefined ? 'r1' : opts.remote;
    const deps = {
      write: async (_f: string, name: string) => { if (name === opts.failOn) throw new Error(`${name} failed`); wrote.push(name); if (name === 'design.json') remote = 'r2'; },
      rev: async () => remote,
    };
    try { return { r: await saveJobFiles(proj, files, deps, opts.force), wrote }; } catch (e) { return { e: e as Error, wrote }; }
  };
  const ok = await run({ known: 'r1' });
  eq('B1 saves design first, then the rest', ok.wrote.join(), 'design.json,info.md,quote.html');
  eq('B1 keeps the new revision', ok.r?.rev, 'r2');
  const part = await run({ known: 'r1', failOn: 'info.md' });
  eq('B1 a later file failing keeps the design saved and says which', `${part.r?.saved.join()}|${part.r?.failed?.name}`, 'design.json|info.md');
  const none = await run({ known: 'r1', failOn: 'design.json' });
  eq('B1 the design failing stops everything', `${!!none.e}|${none.wrote.length}`, 'true|0');
  const other = await run({ known: 'r1', remote: 'r9' });
  eq('B2 saved elsewhere since: nothing written, conflict raised', `${other.e instanceof SaveConflict}|${other.wrote.length}`, 'true|0');
  eq('B2 okayed: saved over it', (await run({ known: 'r1', remote: 'r9', force: true })).wrote.length, 3);
  eq('B2 no revision known (older save): saves as before', (await run({ known: undefined, remote: 'r9' })).wrote.length, 3);
  eq('B2 no file there yet: saves', (await run({ known: 'r1', remote: null })).wrote.length, 3);
  setDropboxStub(async (tool) => { if (tool === 'get_file_metadata') throw Object.assign(new Error('path/not_found'), { code: 'NOT_FOUND' }); return {}; });
  eq('B2 a missing file has no revision', await fileRev('/x'), null);
  setDropboxStub(async () => ({ metadata_type: 'file', file: { rev: 'abc123' } }));
  eq('B2 a file\'s revision is read from Dropbox\'s answer', await fileRev('/x'), 'abc123');
  setDropboxStub(null);
})();
{
  // Schema: old files brought up, newer ones keep their number and say so
  const v1 = normalize({ ...sampleProject(), version: 1 } as unknown as Project);
  eq('B3 a version 1 file opens at this schema', v1.version, SCHEMA_VERSION);
  const newer = normalize({ ...sampleProject(), version: SCHEMA_VERSION + 1 } as unknown as Project);
  eq('B3 a newer file keeps its version and is flagged', `${newer.version}|${fromNewerApp(newer)}`, `${SCHEMA_VERSION + 1}|true`);
  eq('B3 this schema isn\'t flagged', fromNewerApp(base()), false);
}
{
  // Recovery copies: no repeats, at most a dozen, oldest dropped when storage is full
  const mem = new Map<string, string>();
  let cap = Infinity;
  const kv: KV = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { if (v.length > cap) throw new Error('QuotaExceededError'); mem.set(k, v); } };
  const p = base();
  takeSnapshot(p, 'a', kv, 1); takeSnapshot(p, 'b', kv, 2);
  eq('B4 the same design twice is kept once', listSnapshots(kv).length, 1);
  for (let i = 0; i < 20; i++) takeSnapshot({ ...p, name: `v${i}` }, 'w', kv, 10 + i);
  eq('B4 at most a dozen, newest first', `${listSnapshots(kv).length}|${listSnapshots(kv)[0].name}`, '12|v19');
  cap = JSON.stringify(p).length * 3.5;
  eq('B4 storage full: older copies make room', takeSnapshot({ ...p, name: 'last' }, 'w', kv, 99) && listSnapshots(kv)[0].name === 'last' && listSnapshots(kv).length < 12, true);
}
{
  // Shop backup: everything shared, and a restore plan that adds and replaces but never deletes
  useShop.setState({ jobs: { a: { id: 'a', name: 'Sample job A' } as never, b: { id: 'b', name: 'Sample job B' } as never }, prices: { x: { id: 'x', price: 1 } as never } });
  const bk = shopBackup(useShop.getState(), 5);
  eq('B5 backup holds every collection', ['jobs', 'entries', 'todos', 'prices', 'parts', 'furniture', 'cabinets', 'offcuts'].every((k) => k in bk.data), true);
  useShop.setState({ jobs: { a: { id: 'a', name: 'Sample job A, renamed' } as never, c: { id: 'c', name: 'Added later' } as never }, prices: {} });
  const plan = Object.fromEntries(restorePlan(bk).map((x) => [x.kind, `${x.add}/${x.replace}`]));
  eq('B5 restore plan: b back, a replaced, c untouched', `${plan.jobs}|${plan.prices}`, '1/1|1/0');
}

// B6. Saving in place through the portal: the revision checked in the same step, history kept
await (async () => {
  const p = { ...base(), dropbox: { id: 'id:x', path: '/Jobs/Test, Sample', stage: 'quote' as const, rev: 'r1' } };
  const files = ['design.json', 'info.md'].map((name) => ({ name, content: () => name }));
  const seen: (string | undefined)[] = [];
  const deps = (there: string) => ({
    write: async () => undefined, rev: async () => there,
    writeDesign: async (_f: string, _n: string, _c: string, rev?: string) => { seen.push(rev); if (rev && rev !== there) throw new Error(`CONFLICT: changed since ${rev}`); return 'r2'; },
  });
  eq('B6 in-place save sends the known revision and keeps the new one', `${(await saveJobFiles(p, files, deps('r1'))).rev}|${seen.pop()}`, 'r2|r1');
  let conflict = false;
  try { await saveJobFiles(p, files, deps('r7')); } catch (e) { conflict = e instanceof SaveConflict; }
  eq('B6 Dropbox has a newer revision: conflict, nothing saved', conflict, true);
  await saveJobFiles(p, files, deps('r7'), true);
  eq('B6 okayed: saved over it without a revision', seen.pop(), undefined);

  // The portal's side, against a stand-in for Dropbox's API
  const kv = { get: async () => ({ refresh: 'x', access: 'token', accessExp: Date.now() + 6e5, connectedAt: 1 }), put: async () => undefined };
  const env = { PORTAL: kv } as never;
  const calls: { url: string; arg: Record<string, unknown> }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: { headers: Record<string, string>; body?: string }) => {
    const arg = JSON.parse(init.headers['Dropbox-API-Arg'] ?? init.body ?? '{}');
    calls.push({ url, arg });
    if (/upload/.test(url) && (arg.mode as { update?: string })?.update === 'stale') return new Response('{"error_summary":"path/conflict/file/"}', { status: 409 });
    if (/upload/.test(url)) return new Response(JSON.stringify({ path_display: arg.path, rev: 'abc123456', server_modified: '2026-11-27T12:00:00Z', size: 10 }));
    if (/list_revisions/.test(url)) return new Response(JSON.stringify({ entries: [{ rev: 'abc123456', server_modified: '2026-11-27T12:00:00Z', size: 10 }] }));
    if (/download/.test(url)) return new Response('{"old":true}', { headers: { 'content-length': '12' } });
    return new Response('{}');
  }) as typeof fetch;
  try {
    const D = '/CJC/Jobs/To quote/Test, Sample/Cabinet Studio design.json';
    const r = await dbxSaveText(env, D, '{}', 'abc111111');
    eq('B6 portal saves in place, only over the known revision', `${r.rev}|${JSON.stringify(calls[0].arg.mode)}|${calls[0].arg.autorename}`, 'abc123456|{".tag":"update","update":"abc111111"}|false');
    await dbxSaveText(env, D, '{}');
    eq('B6 without a revision: overwrite', JSON.stringify(calls[1].arg.mode), '{".tag":"overwrite"}');
    let msg = '';
    try { await dbxSaveText(env, D, '{}', 'stale'); } catch (e) { msg = (e as Error).message; }
    eq('B6 a changed file comes back as CONFLICT', /^CONFLICT/.test(msg), true);
    // Only Cabinet Studio's own files, in a client's folder under the Jobs folder
    const before = calls.length;
    let refused = 0;
    const bad = [
      '/CJC/Jobs/To quote/../Secret/Cabinet Studio design.json', 'CJC/Jobs/To quote/Test/Cabinet Studio design.json',
      '/CJC/Accounting/Payroll/Cabinet Studio design.json', '/CJC/Jobs/To quote/Test, Sample/notes.json',
      '/CJC/Jobs/Cabinet Studio design.json', '/CJC/Jobs/To quote/Test/a/b/Cabinet Studio design.json', '/CJC/Jobs/To quote/Test, Sample/Client info.exe',
    ];
    for (const p of bad) { try { await dbxSaveText(env, p, ''); } catch { refused++; } }
    eq('B6 anything but a job file in a client folder is refused, before Dropbox is asked', `${refused}|${calls.length - before}`, `${bad.length}|0`);
    eq('B6 a stage folder\'s own subfolder (Completed/2025) is allowed', !!(await dbxSaveText(env, '/CJC/Jobs/Completed/2025/Test, Sample/Orders.md', 'x')).rev, true);
    eq('B6 versions listed', (await dbxRevisions(env, D)).length, 1);
    eq('B6 an old version read by its revision', `${(await dbxReadRevision(env, D, 'abc123456')).content}|${calls[calls.length - 1].arg.path}`, '{"old":true}|rev:abc123456');
    let foreign = '';
    try { await dbxReadRevision(env, D, 'fff999999'); } catch (e) { foreign = (e as Error).message; }
    eq('B6 a revision that isn\'t this file\'s is refused (it could be any file in the Dropbox)', /isn’t one of this file’s/.test(foreign), true);
  } finally { globalThis.fetch = realFetch; }
})();

// B7. Client pages can't be framed by another site, and their type can't be sniffed
await (async () => {
  const env = { PORTAL: { get: async () => null, put: async () => undefined, list: async () => ({ keys: [] }) } } as never;
  const res = await worker.fetch(new Request('https://portal.example/p/notarealtoken123'), env);
  eq('B7 client page: frame-ancestors none', res.headers.get('content-security-policy'), "frame-ancestors 'none'");
  eq('B7 client page: nosniff and no framing', `${res.headers.get('x-content-type-options')}|${res.headers.get('x-frame-options')}`, 'nosniff|DENY');
})();

console.log(failed ? `${failed} of ${failed + passed} audit checks FAILED` : `All ${passed} audit checks passed`);
if (failed) process.exit(1);
