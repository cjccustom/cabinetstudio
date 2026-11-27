// Design productivity (phase 3): the shared property list, group edits, Match properties, arranging,
// locks, assemblies and design alternatives, on the sample kitchen and synthetic jobs only.
//   npm run check:design
import { sampleProject } from '../src/model/defaults';
import { normalize, useStore } from '../src/store';
import { cabinetProps, matchProps, propById, setProp, shared } from '../src/model/cabinetProps';
import { alignDepth, alignVertical, equalGaps, fitRun, matchRows, pack, runSpan } from '../src/model/arrange';
import { layoutRows } from '../src/model/parts';
import { blocking, designChecks } from '../src/model/validate';
import type { Cabinet, Project } from '../src/model/types';

let failed = 0, passed = 0;
export const eq = (what: string, got: unknown, want: unknown) => {
  if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++;
};
const base = () => normalize(sampleProject());
const strip = (c: Cabinet, ...keys: string[]) => JSON.stringify(Object.fromEntries(Object.entries(c).filter(([k]) => !keys.includes(k))));

/* ---------- C1: one property at a time, on one cabinet or many ---------- */
{
  const p = base();
  const bases = p.cabinets.filter((c) => c.kind === 'base').slice(0, 3);
  // Give them different overrides first, so "everything else stays" means something
  p.cabinets = p.cabinets.map((c, i) => (bases.some((b) => b.id === c.id) ? { ...c, overrides: { ...c.overrides, toeKickHeight: 3 + i / 4, doorGap: 0.125 } } : c));
  const cabs = p.cabinets.filter((c) => bases.some((b) => b.id === c.id));
  const hinge = propById('ov:hingeType')!;
  eq('C1 differing toe kicks read as mixed', shared(cabs, propById('ov:toeKickHeight')!).mixed, true);
  eq('C1 the same door gap reads as one value', JSON.stringify(shared(cabs, propById('ov:doorGap')!)), JSON.stringify({ mixed: false, value: 0.125 }));
  const r = setProp(p.cabinets, cabs.map((c) => c.id), hinge, 'compact');
  const after = r.cabinets.filter((c) => cabs.some((b) => b.id === c.id));
  eq('C1 the property is set on all of them', after.every((c) => c.overrides?.hingeType === 'compact'), true);
  eq('C1 their other overrides are kept (toe kicks still differ)', shared(after, propById('ov:toeKickHeight')!).mixed, true);
  eq('C1 nothing else on any of them changes', after.every((c, i) => strip(c, 'overrides') === strip(cabs[i], 'overrides') && JSON.stringify({ ...c.overrides, hingeType: undefined }) === JSON.stringify({ ...cabs[i].overrides, hingeType: undefined })), true);
  eq('C1 cabinets not picked are untouched', r.cabinets.filter((c) => !cabs.some((b) => b.id === c.id)).every((c) => p.cabinets.find((x) => x.id === c.id) === c), true);
  const back = setProp(r.cabinets, cabs.map((c) => c.id), hinge, undefined).cabinets.filter((c) => cabs.some((b) => b.id === c.id));
  eq('C1 back to the job standard removes only that override', back.every((c, i) => JSON.stringify(c.overrides) === JSON.stringify(cabs[i].overrides)), true);
  // One undo for the whole group edit, and redo
  useStore.setState({ project: p, past: [], future: [] });
  useStore.getState().commit((proj) => ({ ...proj, cabinets: setProp(proj.cabinets, cabs.map((c) => c.id), hinge, 'compact').cabinets }));
  eq('C1 a group edit is one step of history', useStore.getState().past.length, 1);
  useStore.getState().undo();
  eq('C1 undo puts every cabinet back', useStore.getState().project.cabinets.filter((c) => cabs.some((b) => b.id === c.id)).every((c) => c.overrides?.hingeType === undefined), true);
  useStore.getState().redo();
  eq('C1 redo applies it to all again', useStore.getState().project.cabinets.filter((c) => cabs.some((b) => b.id === c.id)).every((c) => c.overrides?.hingeType === 'compact'), true);
  // Locked sizes are skipped and named
  const locked = p.cabinets.map((c) => (c.id === cabs[0].id ? { ...c, locks: { width: true } } : c));
  const w = setProp(locked, cabs.map((c) => c.id), propById('c:width')!, 21);
  eq('C1 a locked width is left alone and named', `${w.cabinets.find((c) => c.id === cabs[0].id)!.width === cabs[0].width}|${w.kept.join()}`, `true|${cabs[0].name}`);
  eq('C1 the unlocked ones take the new width', w.cabinets.filter((c) => cabs.slice(1).some((b) => b.id === c.id)).every((c) => c.width === 21), true);
  eq('C1 every property can be read back after writing it', cabinetProps.every((pr) => { const v = pr.read(cabs[0]); return JSON.stringify(pr.read(pr.write(cabs[0], v))) === JSON.stringify(v) || pr.id === 'c:rows'; }), true);
}

/* ---------- C2: Match properties ---------- */
{
  const p = base();
  const [src, a, b] = p.cabinets.filter((c) => c.kind === 'base');
  p.cabinets = p.cabinets.map((c) => (c.id === src.id ? { ...c, overrides: { doorMount: 'inset', hingeType: 'compact', toeKickHeight: 4 }, crown: 'X1' } : c));
  const doors = cabinetProps.filter((x) => x.category === 'doors' || x.category === 'hardware').map((x) => x.id);
  const r = matchProps(p.cabinets, src.id, [a.id, b.id], doors);
  const ta = r.cabinets.find((c) => c.id === a.id)!;
  eq('C2 the chosen properties are copied', `${ta.overrides?.doorMount}|${ta.overrides?.hingeType}`, 'inset|compact');
  eq('C2 what wasn’t chosen isn’t (toe kick, crown)', `${ta.overrides?.toeKickHeight}|${ta.crown}`, 'undefined|undefined');
  eq('C2 identity, placement and size never move', `${ta.id === a.id}|${ta.name === a.name}|${ta.wall === a.wall}|${ta.offset === a.offset}|${ta.width === a.width}`, 'true|true|true|true|true');
  const rows = matchProps(p.cabinets, src.id, [a.id], ['c:rows']).cabinets.find((c) => c.id === a.id)!;
  eq('C2 face rows copied when asked, with their own ids', rows.rows.length === p.cabinets.find((c) => c.id === src.id)!.rows.length && rows.rows.every((r) => !p.cabinets.find((c) => c.id === src.id)!.rows.some((s) => s.id === r.id)), true);
  const lockedT = p.cabinets.map((c) => (c.id === a.id ? { ...c, locks: { height: true }, height: 30 } : c));
  const sz = matchProps(lockedT, src.id, [a.id, b.id], ['c:height']);
  eq('C2 a locked height isn’t copied over, and is named', `${sz.cabinets.find((c) => c.id === a.id)!.height}|${sz.kept.length}`, '30|1');
}

/* ---------- C3 and C5: arranging, with locks ---------- */
{
  const p = base();
  const run = p.cabinets.filter((c) => c.kind === 'base' && c.wall === 'back' && !c.corner).sort((x, y) => x.offset - y.offset).slice(0, 3);
  const ids = run.map((c) => c.id);
  const span = runSpan(p, ids);
  const fit = fitRun(p, ids, 'equal');
  const fitted = fit.cabinets.filter((c) => ids.includes(c.id)).sort((x, y) => x.offset - y.offset);
  eq('C3 equal widths: no problems', fit.problems.length, 0);
  eq('C3 equal widths: all the same within a sixteenth', Math.max(...fitted.map((c) => c.width)) - Math.min(...fitted.map((c) => c.width)) <= 1 / 16 + 1e-9, true);
  eq('C3 equal widths: the run keeps its ends exactly', JSON.stringify(runSpan({ ...p, cabinets: fit.cabinets }, ids)), JSON.stringify(span));
  eq('C3 widths come out in sixteenths', fitted.every((c) => Math.abs(c.width * 16 - Math.round(c.width * 16)) < 1e-9), true);
  const lockedP = { ...p, cabinets: p.cabinets.map((c) => (c.id === ids[0] ? { ...c, locks: { width: true } } : c)) };
  const keep = fitRun(lockedP, ids, 'equal', { from: span.from, to: span.to + 6 });
  eq('C5 fitting a run leaves a locked width alone', keep.cabinets.find((c) => c.id === ids[0])!.width, run[0].width);
  eq('C5 ... and the others take up the change', JSON.stringify(runSpan({ ...p, cabinets: keep.cabinets }, ids).to), JSON.stringify(span.to + 6));
  const allLocked = { ...p, cabinets: p.cabinets.map((c) => (ids.includes(c.id) ? { ...c, locks: { width: true } } : c)) };
  const nope = fitRun(allLocked, ids, 'equal', { from: span.from, to: span.to + 6 });
  eq('C5 every width locked: nothing changes, and it says why', `${nope.cabinets === allLocked.cabinets}|${/locked/.test(nope.problems.join())}`, 'true|true');
  const tight = fitRun(p, ids, 'equal', { from: span.from, to: span.from + 10 });
  eq('C3 a run too short to fit: nothing changes, and it says why', `${tight.cabinets === p.cabinets}|${tight.problems.length > 0}`, 'true|true');
  const prop = fitRun(p, ids, 'proportional', { from: span.from, to: span.to + 12 });
  const pw = prop.cabinets.filter((c) => ids.includes(c.id)).sort((x, y) => x.offset - y.offset).map((c) => c.width);
  eq('C3 in proportion: the widest stays widest', pw.indexOf(Math.max(...pw)) === run.map((c) => c.width).indexOf(Math.max(...run.map((c) => c.width))), true);
  // Gaps and packing
  const spread = { ...p, cabinets: p.cabinets.map((c) => (c.id === ids[1] ? { ...c, offset: c.offset - 2 } : c.id === ids[2] ? { ...c, offset: c.offset + 5 } : c)) };
  const g = equalGaps(spread, ids).cabinets.filter((c) => ids.includes(c.id)).sort((x, y) => x.offset - y.offset);
  const gap = (i: number) => g[i + 1].offset - (g[i].offset + g[i].width);
  eq('C3 equal gaps between them', Math.abs(gap(0) - gap(1)) <= 1 / 16, true);
  const pk = pack(spread, ids).cabinets.filter((c) => ids.includes(c.id)).sort((x, y) => x.offset - y.offset);
  eq('C3 packed together: no gaps left', pk.every((c, i) => i === 0 || Math.abs(c.offset - (pk[i - 1].offset + pk[i - 1].width)) < 1 / 8), true);
  // Lining up
  const up = { ...p, cabinets: p.cabinets.map((c) => (c.id === ids[1] ? { ...c, elevation: 3 } : c)) };
  const tops = alignVertical(up, ids, 'top', ids[0]).cabinets.filter((c) => ids.includes(c.id));
  eq('C3 tops lined up', new Set(tops.map((c) => c.elevation + c.height)).size, 1);
  const deep = { ...p, cabinets: p.cabinets.map((c) => (c.id === ids[1] ? { ...c, depth: c.depth - 3 } : c)) };
  const fr = alignDepth(deep, ids, 'front', ids[0]).cabinets.filter((c) => ids.includes(c.id));
  eq('C3 fronts lined up (the shallow one stands off the wall)', new Set(fr.map((c) => (c.wallInset ?? 0) + c.depth)).size, 1);
  // Rows across cabinets side by side
  const ref = p.cabinets.find((c) => c.id === ids[0])!;
  const twin = { ...p, cabinets: p.cabinets.map((c) => (c.id === ids[1] ? { ...c, height: ref.height, elevation: ref.elevation, rows: ref.rows.map((r, i) => ({ ...r, id: `t${i}`, height: i === 0 ? (r.height ?? 6) + 1 : r.height })) } : c)) };
  const mr = matchRows(twin, [ids[0], ids[1]], ids[0]);
  const h = (proj: Project, id: string) => layoutRows(proj.cabinets.find((c) => c.id === id)!, proj.settings).rows.map((r) => r.height.toFixed(3)).join();
  eq('C3 rails and drawer fronts line up across the two', h({ ...twin, cabinets: mr.cabinets }, ids[1]), h(twin, ids[0]));
  const lockedRow = { ...twin, cabinets: twin.cabinets.map((c) => (c.id === ids[1] ? { ...c, rows: c.rows.map((r, i) => (i === 0 ? { ...r, locked: true } : r)) } : c)) };
  eq('C5 a locked row at another height: nothing changes, it says why', /locked row/.test(matchRows(lockedRow, [ids[0], ids[1]], ids[0]).problems.join()), true);
  eq('C3 the fitted run still passes the design checks', blocking(designChecks({ ...p, cabinets: fit.cabinets }), 'orders').length, 0);
}

export const report = () => {
  console.log(failed ? `${failed} of ${failed + passed} design checks FAILED` : `All ${passed} design checks passed`);
  if (failed) process.exit(1);
};
report();
