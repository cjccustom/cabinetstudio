// Audit, phase 1: each case builds a bad or risky configuration on the sample kitchen and prints what
// the model does with it today. Nothing here changes the app. "REPRO" means the concern is confirmed.
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { buildParts, layoutRows, rowOpenings } from '../src/model/parts';
import { resolveEnds } from '../src/model/layout';
import { cncLayouts, cncOf, partOps, sheetOps } from '../src/model/cnc';
import { camOf, sheetGcode, sheetProgram } from '../src/model/toolpath';
import { readGcode } from '../src/model/gcode';
import { releaseStatus } from '../src/model/release';
import { hardwareOrder } from '../src/model/hardware';
import { estimateMaterials, quoteOf } from '../src/model/quote';
import { revChanges, revSnapshot } from '../src/model/revisions';
import type { Cabinet, Project } from '../src/model/types';

const out: string[] = [];
const say = (id: string, ok: boolean, text: string) => out.push(`${ok ? 'REPRO ' : 'ok    '} ${id}: ${text}`);
const base = () => normalize(sampleProject());
const withCab = (p: Project, name: string, patch: (c: Cabinet) => Cabinet): Project => ({ ...p, cabinets: p.cabinets.map((c) => (c.name === name ? patch(structuredClone(c)) : c)) });
const orders = (p: Project, c: Cabinet) => buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c)).filter((x) => x.order).map((x) => x.order!);
const b = base();
const B = b.cabinets.find((c) => c.kind === 'base' && c.rows.length >= 2) ?? b.cabinets[0];
const W = b.cabinets.find((c) => c.kind === 'wall') ?? b.cabinets[0];
out.push(`sample cabinets used: ${B.name} (base, ${B.rows.length} rows), ${W.name} (wall)`);

// 1a. Fixed rows taller than the cabinet, with an auto row present: overflow hidden
{
  const p = withCab(b, B.name, (c) => ({ ...c, rows: c.rows.map((r, i) => (i === 0 ? { ...r, height: 40 } : { ...r, height: undefined })) }));
  const c = p.cabinets.find((x) => x.name === B.name)!;
  const L = layoutRows(c, p.settings);
  const neg = L.rows.some((r) => r.height <= 0);
  const sumOver = L.rows[L.rows.length - 1].y0 < 0;
  say('1a rows overflow, auto row', neg || sumOver, `row heights ${L.rows.map((r) => r.height.toFixed(2)).join(', ')}, lowest row bottom y0=${L.rows[L.rows.length - 1].y0.toFixed(2)}, leftover reported ${L.leftover}`);
  const o = orders(p, c);
  say('1a -> orders', o.some((x) => x.h <= 0 || x.w <= 0 || x.h > c.height), `fronts ordered: ${o.map((x) => `${x.item} ${x.w.toFixed(3)}x${x.h.toFixed(3)}`).join('; ')}`);
}
// 1b. Fixed rows only, overflowing
{
  const p = withCab(b, B.name, (c) => ({ ...c, rows: c.rows.map((r) => ({ ...r, height: 30 })) }));
  const c = p.cabinets.find((x) => x.name === B.name)!;
  const L = layoutRows(c, p.settings);
  say('1b rows overflow, fixed only', L.leftover < 0, `leftover ${L.leftover.toFixed(2)} (negative = rows run below the bottom rail); rows y0 ${L.rows.map((r) => r.y0.toFixed(2)).join(', ')}`);
}
// 1c. Scribes eating the opening
{
  const p = withCab(b, W.name, (c) => ({ ...c, scribeLeft: c.width / 2, scribeRight: c.width / 2 }));
  const c = p.cabinets.find((x) => x.name === W.name)!;
  const ro = rowOpenings(c, p.settings, buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c)));
  const o = orders(p, c);
  say('1c scribes > width', ro.some((r) => r.w <= 0) || o.some((x) => x.w <= 0), `openings w ${ro.map((r) => r.w.toFixed(2)).join(', ')}; orders ${o.map((x) => `${x.item} ${x.w.toFixed(3)}x${x.h.toFixed(3)}`).join('; ')}`);
}
// 1d. Zero / negative cabinet width
{
  const p = withCab(b, W.name, (c) => ({ ...c, width: 2 }));
  const c = p.cabinets.find((x) => x.name === W.name)!;
  const parts = buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c));
  const bad = parts.filter((x) => x.cut && (x.length <= 0 || x.width <= 0));
  const o = orders(p, c);
  say('1d 2" wide wall cabinet', bad.length > 0 || o.some((x) => x.w <= 0), `cut parts <=0: ${bad.map((x) => `${x.name} ${x.length.toFixed(2)}x${x.width.toFixed(2)}`).join(', ') || 'none'}; orders ${o.map((x) => `${x.item} ${x.w.toFixed(3)}x${x.h.toFixed(3)}`).join('; ')}`);
}
// 2a. Deposit: a date with $0 passes
{
  const p = { ...b, release: { depositDate: '2026-11-01', depositAmount: 0, measured: {}, accepted: {} } };
  const r = releaseStatus(p);
  say('2a deposit date, $0 amount', r.deposit, `deposit counted as received: ${r.deposit}`);
}
// 2b. Accepted measurement survives a later change of the measurement
{
  const p0 = { ...b, release: { depositDate: '2026-11-01', depositAmount: 5000, measured: {} as Record<string, number>, accepted: {} as Record<string, boolean> } };
  const chk = releaseStatus(p0).checks[0];
  p0.release.measured[chk.id] = chk.design + 1; p0.release.accepted[chk.id] = true;
  const p1 = { ...p0, release: { ...p0.release, measured: { ...p0.release.measured, [chk.id]: chk.design + 6 } } };
  const s = releaseStatus(p1).checks.find((c) => c.id === chk.id)!;
  say('2b accepted, then re-measured 6" off', s.status === 'accepted', `${chk.label}: design ${chk.design}, measured ${s.measured}, status ${s.status}`);
}
// 3a. Nesting gap from cnc.bit, not the profiling tool
{
  const p = base();
  const cam = camOf({ tools: [{ slot: 1, name: '1/2" compression', dia: 0.5, job: 'profile', rpm: 18000, feed: 300, plunge: 80, stepdown: 0.8 }] });
  const res = cncLayouts(p);
  const sh = res[0].sheets[0];
  const xs = [...sh.placed].sort((a, c) => a.y - c.y || a.x - c.x);
  let minGap = Infinity;
  for (const a of xs) for (const c of xs) if (a !== c) {
    const overlapY = Math.min(a.y + a.w, c.y + c.w) - Math.max(a.y, c.y);
    if (overlapY > 0 && c.x >= a.x + a.l - 1e-6) minGap = Math.min(minGap, c.x - (a.x + a.l));
  }
  say('3a 1/2" profile bit, 3/8" nest gap', minGap < 0.5 - 1e-6, `smallest gap between parts ${minGap.toFixed(3)}" vs 0.500" bit: paths overlap the neighbour by ${(0.5 - minGap).toFixed(3)}"; warnings: ${sheetProgram(sh, partOps(p, cncOf(p.cutlist!)), cncOf(p.cutlist!), cam).warnings.join(' ') || 'none'}`);
}
// 3b. No drill tool / no profile tool: G-code still produced
{
  const p = base();
  const cnc = cncOf(p.cutlist!);
  const ops = partOps(p, cnc);
  const sh = cncLayouts(p)[0].sheets[0];
  const cam = camOf({ tools: [{ slot: 2, name: '1/4" downcut', dia: 0.25, job: 'pocket', rpm: 18000, feed: 200, plunge: 60, stepdown: 0.25 }] });
  const g = sheetGcode(sh, ops, cnc, cam);
  say('3b no profile/drill tool', g.text.length > 0, `program still written (${g.text.split('\n').length} lines); warnings: ${g.program.warnings.join(' ')}`);
}
// 3c. Rotated parts: sheet transform is a mirror, not a rotation
{
  const p = base();
  p.cutlist = { ...p.cutlist!, options: { ...p.cutlist!.options, considerGrain: false } };
  const cnc = cncOf(p.cutlist);
  const ops = partOps(p, cnc);
  let found = '';
  for (const m of cncLayouts(p)) for (const sh of m.sheets) for (const pl of sh.placed) if (pl.rotated && ops.has(pl.part.id) && !found) {
    const own = ops.get(pl.part.id)!.find((o) => o.kind === 'outline')!;
    const moved = sheetOps({ ...sh, placed: [pl] }, ops)[0].ops.find((o) => o.kind === 'outline')!;
    const ar = (pts: [number, number][]) => pts.reduce((s, q, i) => { const r = pts[(i + 1) % pts.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;
    if (own.kind === 'outline' && moved.kind === 'outline') found = `${pl.part.label}: outline area ${ar(own.pts).toFixed(1)} in part space, ${ar(moved.pts).toFixed(1)} on the sheet (sign flip = mirror image)`;
  }
  if (!found) {
    const sh = cncLayouts(p)[0].sheets[0];
    const pl = sh.placed.find((x) => ops.has(x.part.id))!;
    const own = ops.get(pl.part.id)!.find((o) => o.kind === 'outline')!;
    const moved = sheetOps({ ...sh, placed: [{ ...pl, rotated: true }] }, ops)[0].ops.find((o) => o.kind === 'outline')!;
    const ar = (pts: [number, number][]) => pts.reduce((s, q, i) => { const r = pts[(i + 1) % pts.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;
    if (own.kind === 'outline' && moved.kind === 'outline') found = `${pl.part.label} placed turned: outline area ${ar(own.pts).toFixed(1)} in part space, ${ar(moved.pts).toFixed(1)} on the sheet (sign flip = mirror image)`;
  }
  say('3c rotated side mirrored', /-/.test(found.split('on the sheet')[0].split('space,')[1] ?? '') || /, -/.test(found), found || 'no rotated machined part with grain off');
}
// 3d. Pocket deeper than the material
{
  const p = base();
  p.settings = { ...p.settings, dadoDepth: 1 };
  const cnc = cncOf(p.cutlist!);
  const sh = cncLayouts(p)[0].sheets[0];
  const g = sheetGcode(sh, partOps(p, cnc), cnc, camOf());
  const r = readGcode(g.text, 'mm');
  say('3d 1" dado in 3/4" ply', r.bounds.z0 < -25.4 * 0.76 && g.program.warnings.length === 0, `deepest Z ${(r.bounds.z0 / 25.4).toFixed(3)}"; warnings: ${g.program.warnings.join(' ') || 'none'}`);
}
// 3e. G-code header: no G90/G21/G17 modal safety line
{
  const p = base();
  const cnc = cncOf(p.cutlist!);
  const sh = cncLayouts(p)[0].sheets[0];
  for (const post of ['vendorA', 'vendorB'] as const) {
    const t = sheetGcode(sh, partOps(p, cnc), cnc, camOf({ post })).text;
    const head = t.split('\r\n').slice(0, 6).join(' ');
    say(`3e ${post} header`, !/G90/.test(t) || !/G21/.test(t), `first lines: ${head}`);
  }
}
// 4a. Missing price inside a group, and publish
{
  const p = base();
  const mats = estimateMaterials(p, quoteOf(p));
  say('4a sample estimate missing lines', mats.some((m) => m.missing), `missing: ${mats.filter((m) => m.missing).map((m) => m.label).join(', ') || 'none'}`);
}
// 5a. Hinges: advisory note marks a fully priced hinge line as "missing"
{
  const p = { ...base() };
  p.settings = { ...p.settings, doorMount: 'overlay' as any, hingeType: 'clipTop' as any };
  const h = hardwareOrder(p);
  say('5a hinge advisory as problem', h.problems.some((x) => /check the plate/.test(x.text)), `problems: ${h.problems.map((x) => x.text).join(' | ') || 'none'}`);
}
// 6a. Renaming a cabinet reads as removed + added
{
  const p = base();
  const snap = revSnapshot(p);
  const q = { ...p, cabinets: p.cabinets.map((c) => (c.name === W.name ? { ...c, name: `${c.name}X` } : c)) };
  const ch = revChanges(snap, q);
  say('6a rename = remove + add', ch.lines.some((l) => /removed/.test(l)) && ch.lines.some((l) => /added/.test(l)), ch.lines.join(' | '));
}
// 6b. Two cabinets with the same name collide in the snapshot
{
  const p = base();
  const wid = p.cabinets.find((c) => c.name === W.name)!.id;
  const q = { ...p, cabinets: p.cabinets.map((c) => (c.id === wid ? { ...c, name: B.name } : c)) };
  const snap = revSnapshot(q);
  const r = { ...q, cabinets: q.cabinets.map((c) => (c.id === wid ? { ...c, width: c.width + 3 } : c)) };
  const ch = revChanges(snap, r);
  say('6b duplicate tags', Object.keys(snap).length < q.cabinets.length + 1, `${q.cabinets.length} cabinets, ${Object.keys(snap).length - 1} in the snapshot; change seen: ${ch.lines.join(' | ') || 'none'}`);
}
console.log(out.join('\n'));
// 5b. Frameless overlay still gets the face frame hinge plate
{
  const p = { ...base() };
  p.settings = { ...p.settings, construction: 'frameless' as any, doorMount: 'overlay' as any, hingeType: 'clipTop' as any };
  const h = hardwareOrder(p);
  const plate = h.lines.find((l) => l.part.part === '175H6000');
  console.log(`${plate ? 'REPRO ' : 'ok    '} 5b frameless overlay plate: ${plate ? `${plate.qty} x ${plate.part.part} ${plate.part.description}` : 'no face frame plate'}`);
}
