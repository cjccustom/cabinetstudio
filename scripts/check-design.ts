// Design productivity (phase 3): the shared property list, group edits, Match properties, arranging,
// locks, assemblies and design alternatives, on the sample kitchen and synthetic jobs only.
//   npm run check:design
import { sampleProject } from '../src/model/defaults';
import { normalize, useStore } from '../src/store';
import { cabinetProps, matchProps, propById, setProp, shared } from '../src/model/cabinetProps';
import { alignDepth, alignVertical, equalGaps, fitRun, matchRows, pack, runSpan } from '../src/model/arrange';
import { layoutRows } from '../src/model/parts';
import { blocking, designChecks } from '../src/model/validate';
import type { Cabinet, CabinetKind, Project } from '../src/model/types';
import { addAlt, altTabs, removeAlt, renameAlt, switchAlt } from '../src/model/alternatives';
import { priceQuote } from '../src/model/quote';
import { hardwareOrder } from '../src/model/hardware';
import { optimizerParts, defaultCutlist } from '../src/model/cutlist';
import { eagleRequests } from '../src/model/eagleRequest';
import { designFingerprint } from '../src/model/revisions';
import { releasedChanged } from '../src/model/release';
import { addRoom, jobRooms } from '../src/model/rooms';
import { matches, ranked } from '../src/ui/Commands';
import { columnWidths, makeAssembly, placeAssembly, placedWidth, resizePlaced, resized } from '../src/model/assembly';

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

/* ---------- C4: assemblies keep their rules when resized ---------- */
{
  const p = base();
  const proto = p.cabinets.find((c) => c.kind === 'base')!;
  const mk = (kind: CabinetKind, offset: number, width: number, extra: Partial<Cabinet> = {}): Cabinet => ({ ...structuredClone(proto), id: `t-${kind}-${offset}-${extra.elevation ?? 0}`, name: 'x', kind, wall: 'back', offset, width, ...extra });
  const widthsOf = (cabs: Cabinet[]) => [...new Map(cabs.sort((x, y) => x.offset - y.offset).map((c) => [c.offset, c.width])).values()];
  // A bookcase wall: pilaster, two bookcases, pilaster
  const book = makeAssembly([mk('pilaster', 0, 4), mk('tall', 4, 30), mk('tall', 34, 30), mk('pilaster', 64, 4)], 'Bookcase wall').assembly!;
  eq('C4 bookcases: pilasters fixed, bookcases one equal group, symmetric', `${book.columns.map((c) => c.rule).join()}|${book.columns[1].group === book.columns[2].group}|${book.symmetric}`, 'fixed,flex,flex,fixed|true|true');
  const b80 = resized(book, 80).cabs!;
  eq('C4 bookcases at 80": pilasters stay 4", bookcases equal', widthsOf(b80).join(), '4,36,36,4');
  eq('C4 bookcases at 80": they still meet end to end', b80.sort((x, y) => x.offset - y.offset).every((c, i, all) => i === 0 || Math.abs(c.offset - (all[i - 1].offset + all[i - 1].width)) < 1e-9), true);
  eq('C4 bookcases at 80" 1/16: the total is exact, in sixteenths', columnWidths(book, 80.0625).widths!.reduce((t, w) => t + w, 0), 80.0625);
  // A mudroom: lockers either side of a bench with an upper over it (one column)
  const mud = makeAssembly([mk('tall', 0, 18), mk('base', 18, 48), mk('wall', 18, 48, { elevation: 60 }), mk('tall', 66, 18)], 'Mudroom').assembly!;
  mud.columns[1] = { rule: 'flex', min: 36, max: 60 };
  const m96 = resized(mud, 96).cabs!;
  eq('C4 mudroom: bench and the upper over it stay one width', m96.filter((c) => c.kind === 'base' || c.kind === 'wall').map((c) => c.width).join(), [m96.find((c) => c.kind === 'base')!.width, m96.find((c) => c.kind === 'base')!.width].join());
  eq('C4 mudroom: lockers stay equal', new Set(m96.filter((c) => c.kind === 'tall').map((c) => c.width)).size, 1);
  eq('C4 mudroom: past the bench’s maximum is refused with the reason', /too wide/.test(resized({ ...mud, columns: mud.columns.map((c) => ({ ...c, max: 60 })) }, 400).problem ?? ''), true);
  // A fireplace built-in: bookcases either side of a fixed mantel, mirrored
  const fire = makeAssembly([mk('tall', 0, 24), mk('mantel', 24, 60), mk('tall', 84, 24)], 'Fireplace').assembly!;
  const f120 = resized(fire, 120).cabs!;
  eq('C4 fireplace: the mantel stays 60", the sides mirror', widthsOf(f120).join(), '30,60,30');
  eq('C4 fireplace: too narrow for the mantel is refused', /too narrow/.test(resized(fire, 70).problem ?? ''), true);
  // A closet: hanging, a fixed drawer tower, hanging; one hanging section has a maximum
  const closet = makeAssembly([mk('tall', 0, 30), mk('tall', 30, 18), mk('tall', 48, 40)], 'Closet').assembly!;
  closet.columns = [{ rule: 'flex', min: 24, max: 36 }, { rule: 'fixed' }, { rule: 'flex', min: 24 }];
  closet.symmetric = false;
  const c120 = widthsOf(resized(closet, 120).cabs!);
  eq('C4 closet: the drawer tower stays 18"', c120[1], 18);
  eq('C4 closet: a hanging section stops at its maximum, the other takes the rest', `${c120[0]}|${c120[2]}|${c120[0] + c120[1] + c120[2]}`, '36|66|120');
  // Placed in a job: new ids and names, the rules kept, resizable later
  const placed = placeAssembly(p, book, 'left', 10)!;
  const mine = placed.project!.cabinets.filter((c) => placed.ids!.includes(c.id));
  eq('C4 placed: every cabinet gets a new id and name, rows too', new Set(mine.map((c) => c.id)).size === 4 && mine.every((c) => !p.cabinets.some((x) => x.id === c.id || x.name === c.name)) && mine.every((c) => c.rows.every((r) => !p.cabinets.some((x) => x.rows.some((y) => y.id === r.id)))), true);
  const twice = placeAssembly(placed.project!, book, 'right', 10)!;
  eq('C4 placed twice: the two copies share no ids or names', new Set(twice.project!.cabinets.map((c) => c.id)).size === twice.project!.cabinets.length && new Set(twice.project!.cabinets.map((c) => c.name)).size === twice.project!.cabinets.length, true);
  const inst = mine[0].asm!.inst;
  const grown = resizePlaced(placed.project!, inst, 92).project!;
  eq('C4 a placed assembly resized: 92" overall, pilasters 4", bookcases equal', `${placedWidth(grown, inst)}|${widthsOf(grown.cabinets.filter((c) => c.asm?.inst === inst)).join()}`, '92|4,42,42,4');
  eq('C4 resizing keeps the left end and each cabinet’s own edits', (() => { const g = grown.cabinets.filter((c) => c.asm?.inst === inst); return Math.min(...g.map((c) => c.offset)) === 10 && g.every((c) => strip(c, 'width', 'offset') === strip(placed.project!.cabinets.find((x) => x.id === c.id)!, 'width', 'offset')); })(), true);
  const lockedOne = { ...placed.project!, cabinets: placed.project!.cabinets.map((c) => (c.id === mine.find((x) => x.kind === 'tall')!.id ? { ...c, locks: { width: true } } : c)) };
  const held = resizePlaced(lockedOne, inst, 92);
  eq('C4 a locked width holds its equal set: it can’t grow, and it says so', `${!held.project}|${/too wide/.test(held.problem ?? '')}`, 'true|true');
  eq('C4 ... and at the width it can be, it is', widthsOf(resizePlaced(lockedOne, inst, 68).project!.cabinets.filter((c) => c.asm?.inst === inst)).join(), '4,30,30,4');
  eq('C4 an older saved cabinet (no assembly) still reads as one cabinet', makeAssembly([mk('tall', 0, 30)], 'One').problem !== undefined, true);
}

/* ---------- C6: design alternatives ---------- */
{
  const a = base();
  const fpA = designFingerprint(a);
  const two = addAlt(a, 'Without the tall cabinets');
  eq('C6 a new alternative is a copy, on screen', `${altTabs(two).length}|${altTabs(two).find((t) => t.active)!.name}|${two.cabinets.length === a.cabinets.length}`, `2|Without the tall cabinets|true`);
  // Alternative B: no tall cabinets, inset doors
  const b = { ...two, cabinets: two.cabinets.filter((c) => c.kind !== 'tall'), settings: { ...two.settings, doorMount: 'inset' as const } };
  const priceB = priceQuote(b).total, priceA = priceQuote(a).total;
  eq('C6 the price is the alternative on screen only', priceB !== priceA && priceB < priceA, true);
  const backToA = switchAlt(b, altTabs(b).find((t) => !t.active)!.id);
  eq('C6 switching back: A’s design and price exactly', `${backToA.cabinets.length}|${backToA.settings.doorMount}|${priceQuote(backToA).total}`, `${a.cabinets.length}|${a.settings.doorMount}|${priceA}`);
  const parts = (p: Project) => optimizerParts(p, p.cutlist ?? defaultCutlist(p)).length;
  eq('C6 the cut list leaves out the alternative not on screen', `${parts(backToA)}|${parts(b)}`, `${parts(a)}|${parts(b)}`);
  eq('C6 hardware and Eagle orders leave it out', `${hardwareOrder(backToA).hinges === hardwareOrder(a).hinges}|${JSON.stringify(eagleRequests(backToA)) === JSON.stringify(eagleRequests(a))}`, 'true|true');
  eq('C6 nothing from B leaks into A (inset doors stay in B)', backToA.alts!.find((x) => x.name === 'Without the tall cabinets')!.settings!.doorMount, 'inset');
  // Approvals and releases stay with the alternative they were for
  const fpB = designFingerprint(b);
  eq('C6 each alternative has its own fingerprint', fpB !== designFingerprint(backToA), true);
  eq('C6 switching away and back gives the same fingerprint', designFingerprint(switchAlt(switchAlt(backToA, altTabs(backToA).find((t) => !t.active)!.id), altTabs(backToA).find((t) => t.active)!.id)), designFingerprint(backToA));
  eq('C6 a job without alternatives keeps its fingerprint as before', designFingerprint(a), fpA);
  const released = { ...backToA, release: { depositDate: '', depositAmount: 0, measured: {}, accepted: {}, released: { at: 1, fingerprint: designFingerprint(backToA) } } };
  eq('C6 released as A: switching to B says the released design isn’t on screen', `${releasedChanged(released)}|${releasedChanged(switchAlt(released, altTabs(released).find((t) => !t.active)!.id))}`, 'false|true');
  // Rooms travel with their alternative
  const roomy = addRoom(backToA, 'Pantry');
  const withAlt = addAlt(roomy, 'Pantry only');
  const onlyPantry = removeAlt(withAlt, altTabs(withAlt).find((t) => !t.active && t.name !== 'Pantry only' && t.name !== 'Without the tall cabinets')!.id);
  eq('C6 an alternative keeps every room', jobRooms(withAlt).length, 2);
  eq('C6 removing an alternative leaves the others', altTabs(onlyPantry).length, 2);
  eq('C6 renaming', altTabs(renameAlt(onlyPantry, altTabs(onlyPantry)[0].id, 'Option 1')).some((t) => t.name === 'Option 1'), true);
}

/* ---------- C7: command search ---------- */
{
  const cmds = [{ id: 'a', label: 'Add Base, drawer over door', group: 'Cabinet', keywords: 'base 18' }, { id: 'b', label: 'Go to Quote', group: 'Tab' }, { id: 'c', label: 'Add Bookcase wall', group: 'Assembly (My cabinets)', keywords: 'assembly' }];
  eq('C7 every word typed has to match', cmds.filter((c) => matches(c, 'add base')).map((c) => c.id).join(), 'a');
  eq('C7 words match the group and keywords too', cmds.filter((c) => matches(c, 'assembly')).map((c) => c.id).join(), 'c');
  eq('C7 nothing typed: everything', cmds.filter((c) => matches(c, '')).length, 3);
  eq('C7 starred ones come first', ranked(cmds, ['c']).map((c) => c.id).join(), 'c,a,b');
}

/* ---------- Cached checks never go stale ---------- */
{
  const p = base();
  const first = designChecks(p);
  eq('cache: the same design asked twice shares one answer', designChecks(p), first);
  const broken = { ...p, cabinets: p.cabinets.map((c, i) => (i === 0 ? { ...c, width: 2 } : c)) };
  eq('cache: a changed design (a new project) is checked afresh', blocking(designChecks(broken), 'orders').length > 0 && blocking(first, 'orders').length === 0, true);
  eq('cache: going back to the first design gives its own answer again', designChecks(p), first);
}

export const report = () => {
  console.log(failed ? `${failed} of ${failed + passed} design checks FAILED` : `All ${passed} design checks passed`);
  if (failed) process.exit(1);
};
report();
