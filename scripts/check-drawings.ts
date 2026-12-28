// Drawings (phase 3): drawing QA, the scale bar and stated scales on letter and tabloid, custom and
// orphaned dimension edits, revisions issued across every room, and the installation set. Sample
// kitchen and synthetic jobs only.   npm run check:drawings
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { customerSet, drawingsOf, installSet, jobCustomerSet, shopSet, type Sheet } from '../src/drawings/sheets';
import { drawingQA, orphanEdits, walkSheet } from '../src/drawings/qa';
import { drawnDimIds } from '../src/drawings/draw';
import { issueJobRevision, jobRevisionPlan, designFingerprint } from '../src/model/revisions';
import { addRoom, jobRooms, switchRoom } from '../src/model/rooms';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const base = () => normalize(sampleProject());
const on = (p: Project, paper: 'letter' | 'tabloid'): Project => ({ ...p, drawings: { ...drawingsOf(p), paper } });
const blocks = (sheets: Sheet[], paper: 'letter' | 'tabloid', p?: Project) => drawingQA(sheets, paper, p ? drawingsOf(p).edits : undefined, drawnDimIds()).filter((f) => f.level === 'block');

/* ---------- D1 and D5: QA and print scale on both papers ---------- */
for (const paper of ['tabloid', 'letter'] as const) {
  const p = on(base(), paper);
  for (const [name, sheets] of [['customer', customerSet(p, drawingsOf(p))], ['shop', shopSet(p, drawingsOf(p))], ['install', installSet(p, drawingsOf(p))]] as const) {
    eq(`D1 ${paper} ${name} set: nothing that blocks printing`, blocks(sheets, paper).map((f) => `${f.sheet} ${f.message}`).join(' | '), '');
  }
  const sheets = customerSet(p, drawingsOf(p));
  const withBar = sheets.filter((s) => /class="scalebar"/.test(s.svg));
  eq(`D5 ${paper}: single-scale sheets carry a scale bar`, withBar.length > 0 && withBar.every((s) => (s.views ?? []).every((v) => v.scale === s.views![0].scale)), true);
  // The bar measures feet × the scale, and the drawing is at that scale: checked from the SVG itself
  const bar = /data-perfoot="([\d.]+)" data-feet="(\d+)"><line class="sb" x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)"/.exec(withBar[0].svg)!.slice(1).map(Number);
  eq(`D5 ${paper}: the bar is feet × scale long on paper`, Math.abs((bar[3] - bar[2]) - bar[0] * bar[1]) < 0.001, true);
  const k = Number(/class="varea"[^>]*data-k="([\d.]+)"/.exec(withBar[0].svg)![1]);
  eq(`D5 ${paper}: the view is drawn at the bar's scale`, Math.abs(k * 12 - bar[0]) < 0.002, true);
  // Tampered: a wrong scale in the title block, a stretched bar, something off the sheet
  const one = withBar[0];
  const lie = { ...one, svg: one.svg.replace(/Scale: [^<]+</, 'Scale: 3" = 1\'-0"<') };
  eq(`D5 ${paper}: a title block stating the wrong scale blocks`, drawingQA([lie], paper).some((f) => f.kind === 'scale' && f.level === 'block'), true);
  const stretched = { ...one, svg: one.svg.replace(/(<line class="sb" x1="[\d.]+" y1="[\d.]+" x2=")([\d.]+)/, (_, a, x) => `${a}${Number(x) + 0.25}`) };
  eq(`D5 ${paper}: a scale bar that doesn't measure what it says blocks`, drawingQA([stretched], paper).some((f) => /scale bar is/.test(f.message)), true);
  const off = { ...one, svg: one.svg.replace('</svg>', '<text class="t" x="16.9" y="3" font-size="0.1">OFF THE SHEET</text></svg>') };
  eq(`D1 ${paper}: text past the border blocks`, drawingQA([off], paper).some((f) => f.kind === 'outside'), paper === 'letter' || true);
}
{
  // Overlapping dimension figures, a run with no overall
  const svg = (inner: string) => `<svg class="dwg" viewBox="0 0 17 11">${inner}</svg>`;
  const two = svg('<text class="dt" x="5" y="5" font-size="0.09" text-anchor="middle">24"</text><text class="dt" x="5.02" y="5" font-size="0.09" text-anchor="middle">30"</text>');
  eq('D1 dimension figures printed over each other: flagged', drawingQA([{ id: 'X', number: 'X', title: 'x', svg: two }], 'tabloid').some((f) => f.kind === 'overlap'), true);
  const hits = (dims: [number, number][]) => svg(dims.map(([a, b]) => `<rect class="hit" x="1" y="1" width="1" height="1" data-dim="elev:back|h|${a}|${b}|0" data-text="x" data-measured="x"/>`).join(''));
  eq('D1 a chain of widths with no overall: flagged', drawingQA([{ id: 'X', number: 'X', title: 'x', svg: hits([[0, 30], [30, 60]]) }], 'tabloid').some((f) => f.kind === 'overall'), true);
  eq('D1 the same chain with its overall: fine', drawingQA([{ id: 'X', number: 'X', title: 'x', svg: hits([[0, 30], [30, 60], [0, 60]]) }], 'tabloid').some((f) => f.kind === 'overall'), false);
  const clipped = svg('<defs><clipPath id="c"><rect x="1" y="1" width="2" height="2"/></clipPath></defs><g clip-path="url(#c)"><line class="o" x1="0" y1="2" x2="30" y2="2"/></g>');
  eq('D1 a detail clipped to its frame isn’t off the sheet', walkSheet(clipped).shapes.every((b) => b.x1 <= 3.001), true);
}

/* ---------- D2: custom and orphaned dimension edits ---------- */
{
  const p = base();
  customerSet(p, drawingsOf(p));
  // The back wall's overall dimension: it changes when the wall does
  const target = [...drawnDimIds()].find((id) => id.startsWith('elev:back|h|0|') && Number(id.split('|')[3]) === p.room.width)!;
  const edited: Project = { ...p, drawings: { ...drawingsOf(p), edits: { dims: { [target]: { text: 'VERIFY' } } } } };
  const sheets = customerSet(edited, drawingsOf(edited));
  eq('D2 text typed over a dimension prints in italics (class dto)', sheets.some((s) => /class="dt dto"[^>]*>VERIFY</.test(s.svg)), true);
  eq('D2 and QA lists it as custom', drawingQA(sheets, 'tabloid', drawingsOf(edited).edits, drawnDimIds()).some((f) => f.kind === 'custom' && /VERIFY/.test(f.message)), true);
  // The design changes under it: the room is measured 4" wider
  const wider = { ...edited, room: { ...edited.room, width: edited.room.width + 4 } };
  const after = customerSet(wider, drawingsOf(wider));
  const drawn = new Set(drawnDimIds());
  eq('D2 the wall’s overall dimension was found to edit', !!target, true);
  eq('D2 the old text is never shown on the changed dimension', after.some((s) => />VERIFY</.test(s.svg)), false);
  const orphans = orphanEdits(drawingsOf(wider).edits, drawn);
  eq('D2 the edit is reported as orphaned', orphans.length === 1 && orphans[0].id === target, true);
  eq('D2 with the dimension now there to move it to (same view and direction)', !!orphans[0].nearest && orphans[0].nearest.split('|')[0] === target.split('|')[0] && orphans[0].nearest.split('|')[1] === 'h', true);
  eq('D2 QA reports it too', drawingQA(after, 'tabloid', drawingsOf(wider).edits, drawn).some((f) => f.kind === 'orphan'), true);
}

/* ---------- D2: revisions across every room ---------- */
{
  const one = base();
  const two = addRoom(one, 'Pantry');
  const pantry = { ...two, cabinets: [{ ...structuredClone(one.cabinets.find((c) => c.kind === 'base')!), id: 'pantry-b', name: 'P1', offset: 0, wall: 'back' as const }] };
  // Rev 1 for the whole job, then a change in the kitchen only (the pantry on screen)
  const r1 = issueJobRevision(pantry, 'First issue', designFingerprint(pantry), {}, 1);
  eq('D2 Rev 1 on every room', jobRooms(r1).map((r) => r.project.drawings?.rev).join(), '1,1');
  const kitchenId = jobRooms(r1).find((r) => r.name !== 'Pantry')!.id;
  const inKitchen = switchRoom(r1, kitchenId);
  const changedCab = inKitchen.cabinets[0];
  const edited = { ...inKitchen, cabinets: inKitchen.cabinets.map((c, i) => (i === 0 ? { ...c, width: c.width + 1 } : c)) };
  const plan = jobRevisionPlan(edited);
  eq('D2 the plan lists the kitchen’s change and nothing in the pantry', `${plan.rev}|${plan.rooms.find((r) => r.id === kitchenId)!.lines.length > 0}|${plan.rooms.find((r) => r.name === 'Pantry')!.lines.length}`, '2|true|0');
  const r2 = issueJobRevision(edited, '', designFingerprint(edited), {}, 2);
  const rooms = jobRooms(r2);
  eq('D2 Rev 2 on every room, the same number', rooms.map((r) => r.project.drawings?.rev).join(), '2,2');
  eq('D2 the changed cabinet kept by its permanent id', r2.drawingIssues![1].rooms.find((r) => r.id === kitchenId)!.ids.includes(changedCab.id), true);
  eq('D2 a room without changes says so', rooms.find((r) => r.name === 'Pantry')!.project.drawings!.revisions!.slice(-1)[0].note, 'No changes in this room');
  eq('D2 earlier issues kept', r2.drawingIssues!.map((x) => x.rev).join(), '1,2');
  eq('D2 after issuing, nothing left to list', jobRevisionPlan(r2).rooms.every((r) => !r.lines.length), true);
  eq('D2 the job-wide set numbers each room’s sheets', jobCustomerSet(r2).some((s) => /^2-/.test(s.number)), true);
}

/* ---------- D3: the installation set ---------- */
{
  const p = base();
  const sheets = installSet(p, drawingsOf(p));
  const walls = new Set(p.cabinets.map((c) => c.wall)).size;
  eq('D3 a floor plan and a sheet per wall', sheets.length, walls + 1);
  const text = sheets.map((s) => s.svg).join('');
  eq('D3 placement from the corner and heights', /left edge [^<]+ from the corner/.test(text) && /AFF/.test(text), true);
  eq('D3 blocking behind the uppers', /Blocking/.test(text), true);
  eq('D4 install elevations give each cabinet edge from the left corner', sheets.slice(1).every((x) => />from the left corner</.test(x.svg)), true);
  eq('D4 customer elevations don’t', customerSet(p, drawingsOf(p)).some((x) => />from the left corner</.test(x.svg)), false);
  eq('D3 no box parts (no cut parts tables)', /Cut parts|parts-table|Qty<\/th>/.test(text), false);
}

/* ---------- Letter paper with pilasters and a coffered ceiling: nothing past the border ---------- */
{
  const p0 = base();
  const pil = { ...p0.cabinets[0], id: 'pl1', name: 'P1', kind: 'pilaster' as const, width: 6, height: 90, depth: 12.75, offset: 60, pilaster: { plinth: 0, capital: 2.75, breaks: [34], band: 5, bandMold: '7090', proud: 0.75, face: 'shop' as const, stile: 1.5, rail: 1.5, topRail: 1.5, panelThickness: 0.25, rabbet: 0.375, wrap: { h: 6, cap: 1.5, t: 0.75 }, seat: 6 }, crown: '5728' };
  const p = on({ ...p0, cabinets: [...p0.cabinets, pil as never], ceiling: { on: true, across: 3, deep: 3, perimeter: true, walls: { front: 13.5 }, picture: 'custom:Picture Moulding:1.5x0.8125:shop', crown: '5728' } } as Project, 'letter');
  const sheets = shopSet(p, drawingsOf(p));
  eq('letter: a pilaster and a coffered ceiling print with nothing past the border', blocks(sheets, 'letter').map((f) => `${f.sheet} ${f.message}`).join(' | '), '');
  eq('letter: the pilaster’s order of work goes under its parts, not beside the drawing', sheets.some((x) => /P1 (shop drawing|parts)/.test(x.title) && /Order of work/.test(x.svg)) && !sheets.find((x) => x.title === 'P1 shop drawing')!.svg.includes('Order of work</h3><ol><li>Mill'), true);
}

/* ---------- Moulded seam and wall fillets drawn on the wall elevation ---------- */
{
  const { wallElevation } = await import('../src/drawings/views');
  const { wallLength } = await import('../src/model/layout');
  const p0 = base();
  const tpl = p0.cabinets.find((c) => c.wall === 'back' && c.kind === 'wall')!;
  const w = (wallLength(p0.room, 'back') - 1.25) / 2;
  const two = (profile?: 'ovolo') => [0, 1].map((i) => ({ ...tpl, id: `fx${i}`, name: `FX${i + 1}`, offset: 0.5 + i * (w + 0.25), width: w, installGap: i === 0 ? 0.25 : undefined,
    seamCover: { width: 1.5, thickness: 0.5, profile, wallLeft: i === 0, wallRight: i === 1 } }));
  const lines = (profile?: 'ovolo') => {
    const p = { ...p0, cabinets: [...p0.cabinets.filter((c) => c.wall !== 'back'), ...two(profile)] };
    return (wallElevation(p, 'back', { x: 0, y: 0, w: 10, h: 7 }, 'shop').svg.match(/<line class="thin"/g) ?? []).length;
  };
  // Seam fillet: a quirk inside both edges; each wall fillet: one, on its inside edge
  eq('fillets: moulded fillets show their quirk lines on the elevation', lines('ovolo') - lines(), 4);
}

// Sub-crown on every wall section (it is one part, carried by the run's first case) and the build-up detail
{
  const { sideSection, crownBuildItems } = await import('../src/drawings/views');
  const { plywoodCutSheets, optimizedSheets } = await import('../src/drawings/packet');
  const { wallLength } = await import('../src/model/layout');
  const p0 = base();
  const tpl = p0.cabinets.find((c) => c.wall === 'back' && c.kind === 'wall')!;
  const w = (wallLength(p0.room, 'back') - 1.25) / 2;
  const two = [0, 1].map((i) => ({ ...tpl, id: `sc${i}`, name: `SC${i + 1}`, offset: 0.5 + i * (w + 0.25), width: w, installGap: i === 0 ? 0.25 : undefined,
    crown: tpl.crown ?? 'BR-8010', crownBuild: { subCrown: 3.5625, rise: 3.5625, drop: 0, extra: [] }, seamCover: { width: 1.5, thickness: 0.5, profile: 'ovolo' as const } }));
  const p = { ...p0, cabinets: [...p0.cabinets.filter((c) => c.wall !== 'back'), ...two] };
  const sec = sideSection(p, two[1], { x: 0, y: 0, w: 4, h: 8 }).svg;
  eq('sub-crown: drawn on the section of a case that does not carry it', /Sub-crown 3\/4" × 3 9\/16"/.test(sec), true);
  eq('sub-crown: its ovolo named on the section', /ovolo bottom edge/.test(sec), true);
  const items = crownBuildItems(p);
  eq('crown build-up: one detail for the matching cases', items.length, 1);
  eq('crown build-up: names both cases', /SC1, SC2/.test(items[0]?.title ?? ''), true);
  const ply = plywoodCutSheets(p, { ...drawingsOf(p), paper: 'letter' }, [], optimizedSheets(p), 'P');
  const first = ply[0]?.svg ?? '';
  const pieceText = (first.match(/<text[^>]*>[^<]*<\/text>/g) ?? []).filter((t) => / × /.test(t) && !/italic/.test(t)).length;
  eq('plywood layout: every piece on the sheet prints its size', pieceText >= (first.match(/<tr><td style="background/g) ?? []).length, true);
  eq('plywood layout: pieces coloured by size', /fill="#f4c7c3"/.test(first), true);
}

console.log(failed ? `${failed} of ${failed + passed} drawing checks FAILED` : `All ${passed} drawing checks passed`);
if (failed) process.exit(1);
