// CS-637: independently measured solid-top parts and manufacturing outputs, using fictional cases.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assemblyView } from '../src/drawings/assembly';
import { dimText } from '../src/drawings/draw';
import { drawingsOf, setDocument, shopSet } from '../src/drawings/sheets';
import { sidePanelLayout, sideSection } from '../src/drawings/views';
import { defaultCnc, partOps } from '../src/model/cnc';
import { defaultCutlist, designParts, partsCsv } from '../src/model/cutlist';
import { cabinetFromPreset, defaultSettings, presets, sampleProject } from '../src/model/defaults';
import { resolveEnds } from '../src/model/layout';
import { buildParts } from '../src/model/parts';
import type { Cabinet, Part, Project, ShopSettings, VisualBox } from '../src/model/types';
import { blocking, cabinetChecks } from '../src/model/validate';
import { normalize } from '../src/store';

const output = process.argv[2];
const settings = { ...defaultSettings, boxActualThickness: 0.75 };
const make = (id: string): Cabinet => ({ ...cabinetFromPreset(presets.find((p) => p.id === id)!, 'back', 36, []), id, name: id });
const wall = { ...make('wall-corner'), corner: undefined, id: 'straight', name: 'Fictional wall case', width: 30 };
const tall: Cabinet = { ...wall, height: 84, kind: 'tall', name: 'Fictional tall case' };
const job = (cab: Cabinet, s: ShopSettings = settings): Project => ({ ...sampleProject(), cabinets: [cab], settings: s });
const actualParts = (cab: Cabinet, s: ShopSettings = settings) => {
  const p = job(cab, s);
  return buildParts(cab, s, resolveEnds(p.room, p.cabinets, cab));
};
const top = (ps: Part[]) => ps.find((p) => p.role === 'top')!.boxes;
const rails = (ps: Part[]) => ps.filter((p) => p.name === 'Top rail').flatMap((p) => p.boxes);
const upper = (box: VisualBox) => box.min[1] + box.size[1];
const reveal = (ps: Part[]) => Math.min(...top(ps).map((box) => box.min[1])) - Math.max(...rails(ps).map((box) => box.min[1]));
const issues = (cab: Cabinet, s: ShopSettings = settings) => cabinetChecks(job(cab, s), cab).filter((c) => c.code === 'top-rail-reveal');
const eq = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const frame = { x: 0, y: 0, w: 9, h: 9 };
const svgCards: string[] = [];
let passed = 0;
if (output) mkdirSync(output, { recursive: true });
function run(name: string, test: () => void) {
  test();
  passed++;
  console.log(`ok ${name}`);
}

for (const [width, stock, expected] of [
  [1.5, 0.75, 0.75], [1.5, 23 / 32, 0.78125], [6, 0.75, 0.5], [6, 23 / 32, 0.5],
] as const) {
  run(`${width} in rail, ${stock} in actual stock, ${expected} in physical reveal`, () => {
    const c = { ...wall, leftEnd: 'hidden' as const, rightEnd: 'exposed' as const, overrides: { topRailWidth: width, boxActualThickness: stock } };
    const p = job(c);
    const ps = actualParts(c);
    const inside = top(ps)[0].min[1];
    const outside = upper(top(ps)[0]);
    const railBottom = rails(ps)[0].min[1];
    eq(top(ps)[0].size[1], stock);
    eq(c.height - railBottom, width);
    eq(inside - railBottom, expected);
    eq(outside - railBottom, expected + stock);
    eq(outside, width === 1.5 ? c.height : c.height - 6 + 0.5 + stock);
    assert.equal(issues(c).length, 0);
    const [hidden, exposed] = ps.filter((part) => part.role === 'side');
    eq(Math.max(...hidden.boxes.map(upper)), outside);
    eq(Math.max(...exposed.boxes.map(upper)), c.height);
    eq(Math.max(...ps.filter((part) => part.role === 'back').flatMap((part) => part.boxes.map(upper))), outside);

    const svg = sideSection(p, c, frame).svg;
    assert.ok(svg.includes(`${dimText(expected)} inside reveal`));
    const layout = sidePanelLayout(p, c, frame)!;
    assert.ok(layout.notes.some((note) => /Rabbets .* across the top for the top/.test(note)));
    if (width === 6) assert.ok(layout.notes.some((note) => /not the mirror.*dado for the top/.test(note)));

    const cnc = [...partOps(p, defaultCnc).values()];
    assert.equal(cnc.length, 2);
    for (const [i, ops] of cnc.entries()) {
      const pocket = ops.find((op) => op.kind === 'pocket' && /for the top$/.test(op.what ?? ''));
      assert.ok(pocket?.kind === 'pocket');
      assert.equal(pocket.what, width === 6 && i === 1 ? 'dado for the top' : 'rabbet for the top');
      eq(Math.min(...pocket.pts.map(([y]) => y)), inside);
      eq(Math.max(...pocket.pts.map(([y]) => y)), outside);
      eq(pocket.depth, settings.dadoDepth);
    }
    svgCards.push(sectionDetail(width, stock, top(ps)[0], rails(ps)[0], hidden.boxes[0], exposed.boxes[0], settings.dadoDepth));
  });
}

run('cabinet override above minimum and default/legacy fallback', () => {
  const override = { ...tall, overrides: { topRailWidth: 6, topRailLap: 0.875 } };
  eq(reveal(actualParts(override)), 0.875);
  assert.equal(issues(override).length, 0);
  const saved = job({ ...tall, overrides: { topRailWidth: 6 } });
  const old = { ...settings } as Partial<ShopSettings>;
  delete old.topRailLap;
  const restored = normalize(JSON.parse(JSON.stringify({ ...saved, settings: old })));
  eq(reveal(actualParts(restored.cabinets[0], restored.settings)), 0.5);
  eq(reveal(actualParts(saved.cabinets[0], old as ShopSettings)), 0.5);
  const nominalDifferent = { ...settings, boxThickness: 0.875, boxActualThickness: 0.75 };
  eq(reveal(actualParts(wall, nominalDifferent)), 0.75);
});

run('undersized flush or extended reveal and an impossible drop are manufacturing blocks', () => {
  for (const overrides of [{ topRailWidth: 1.2 }, { topRailWidth: 6, topRailLap: 0.25 }]) {
    const cab = { ...wall, overrides };
    assert.ok(reveal(actualParts(cab)) < 0.5);
    assert.equal(blocking(issues(cab), 'cnc').length, 1);
    assert.equal(blocking(issues(cab), 'orders').length, 1);
    assert.match(sideSection(job(cab), cab, frame).svg, /DO NOT CUT/);
  }
  const impossible = { ...tall, overrides: { topRailWidth: 6, topRailLap: 5.5 } };
  assert.match(issues(impossible)[0].message, /stand above the case top/);
  const boundary = { ...wall, overrides: { topRailWidth: 1.25 } };
  eq(reveal(actualParts(boundary)), 0.5);
  assert.equal(issues(boundary).length, 0);
});

run('left and right corner cases drop only hidden ends and both backs', () => {
  for (const side of ['left', 'right'] as const) {
    const corner = make('wall-corner');
    assert.ok(corner.corner);
    const c = { ...corner, corner: { ...corner.corner, side }, leftEnd: 'hidden' as const, rightEnd: 'exposed' as const, overrides: { topRailWidth: 6 } };
    const ps = actualParts(c);
    eq(reveal(ps), 0.5);
    assert.equal(rails(ps).length, 2);
    const h = c.height - 4.75;
    const sides = ps.filter((part) => part.role === 'side');
    assert.deepEqual(sides.map((p) => p.length), side === 'left' ? [c.height, h] : [h, c.height]);
    for (const back of ps.filter((p) => p.role === 'back')) eq(upper(back.boxes[0]), h);
    assert.ok(sides.some((p) => p.note?.includes('rabbet')) && sides.some((p) => p.note?.includes('dado')));
    assert.equal(issues(c).length, 0);
  }
});

run('frameless and stretchers excluded; solid-base normal reveal verified', () => {
  const options = { topRailWidth: 6, topRailLap: 0.25 };
  const fl = { ...wall, overrides: { ...options, construction: 'frameless' as const } };
  assert.equal(issues(fl).length, 0);
  eq(upper(top(actualParts(fl))[0]), fl.height);
  assert.equal(rails(actualParts(fl)).length, 0);
  const base = { ...make('base-1dr2'), overrides: options };
  assert.equal(actualParts(base).filter((part) => part.role === 'stretcher').length, 2);
  assert.equal(issues(base).length, 0);
  const solid = { ...base, overrides: undefined, build: { top: 'solid' as const } };
  eq(reveal(actualParts(solid)), 0.75);
  assert.equal(issues(solid).length, 0);
});

run('tops, bottoms, fixed shelves, adjustable shelves and dividers agree with the CSV and assembly', () => {
  const c: Cabinet = { ...tall, name: 'Section test cabinet', depth: 15.75, leftEnd: 'hidden', rightEnd: 'exposed',
    overrides: { topRailWidth: 6 },
    rows: [
      { ...wall.rows[0], id: 'open', type: 'open', height: 28, dividers: 1, shelves: 1 },
      { ...wall.rows[0], id: 'fixed', type: 'open', height: null, dividers: 0, shelves: 1, fixedShelves: true },
    ],
  };
  const p = job(c, { ...settings, backThickness: 0.46875, backRabbetWidth: 0.625 });
  const ps = actualParts(c, p.settings);
  const parts = designParts(p, defaultCutlist(p));
  const csv = partsCsv(p, defaultCutlist(p));
  const mounting = ps.filter((x) => ['top', 'bottom', 'divider'].includes(x.role) || x.name === 'Fixed shelf');
  assert.deepEqual([...new Set(mounting.map((part) => part.name))].sort(), ['Bottom', 'Divider', 'Fixed shelf', 'Top']);
  for (const part of mounting) {
    // 15-3/4 overall less the 3/4 frame and the 5/8 back joinery. The cabinet front is at 15 inches.
    // A shelf fixed in its row still has the existing shelf setback. A structural
    // shelf dividing two rows uses the full front-to-back depth.
    const setback = part.name === 'Fixed shelf' && part.note?.includes('in the open shelves') ? 0.25 : 0;
    const depth = 14.375 - setback;
    eq(part.width, depth);
    for (const box of part.boxes) {
      eq(box.min[2], 0.625);
      eq(box.min[2] + box.size[2], 15 - setback);
    }
    assert.ok(parts.some((row) => row.name === part.name && row.length === part.length && row.width === part.width));
    assert.ok(csv.split('\n').some((row) => row.includes(part.name) && row.includes(String(depth))));
  }
  const adjustable = ps.find((part) => part.name === 'Adjustable shelf');
  assert.ok(adjustable);
  assert.ok(adjustable.width < 14.375, 'adjustable shelf keeps its existing front setback');
  assert.ok(assemblyView(p, c, frame).legend.some((row) => row.name === 'Top'));
  const drawings = drawingsOf(p);
  const sheets = shopSet(p, drawings);
  assert.ok(sheets.some((sheet) => sheet.title.includes('parts & assembly') && sheet.svg.includes('14 3/8')));
  assert.ok(sheets.some((sheet) => sheet.svg.includes('1/2&quot; inside reveal')));
  if (output) writeFileSync(join(output, 'CS-637 fictional shop sheets.html'), setDocument('CS-637 fictional shop sheets', sheets, drawings.paper));
});

function sectionDetail(width: number, stock: number, topBox: VisualBox, railBox: VisualBox, hidden: VisualBox, exposed: VisualBox, jointDepth: number) {
  const outside = upper(topBox), inside = topBox.min[1], bottom = railBox.min[1], railTop = upper(railBox);
  const y = (height: number) => 86 + (railTop - height) * 28;
  const zEdge = railBox.min[2];
  const x = (depth: number) => 257 + (depth - zEdge) * 28;
  const box = (b: VisualBox, cls: string) => `<rect x="${x(b.min[2])}" y="${y(upper(b))}" width="${b.size[2] * 28}" height="${b.size[1] * 28}" class="${cls}"/>`;
  const ln = (x1: number, y1: number, x2: number, y2: number, cls = 'w') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>`;
  const measured = (a: number, b: number, at: number, start: number, labX: number, labY: number, label: string) => [
    ln(start, y(a), at + 5, y(a)), ln(start, y(b), at + 5, y(b)),
    ln(at, y(a), at, y(b), 'd'),
    ln(at - 4, y(a) + 3, at + 4, y(a) - 3, 'd'), ln(at - 4, y(b) + 3, at + 4, y(b) - 3, 'd'),
    `<text x="${labX}" y="${labY}" class="value">${label}</text>`,
  ].join('');
  const thickness = stock === 0.75 ? '3/4 in' : '23/32 in';
  const actualReveal = Number((inside - bottom).toFixed(5));
  const title = width === 1.5 ? 'Normal · 1-1/2 in top rail' : 'Extended · 6 in top rail';
  return `<svg width="562" height="365" viewBox="0 0 562 365" role="img" xmlns="http://www.w3.org/2000/svg">
 <title>${title}, ${thickness} actual stock</title>
 <style>text{font-family:Arial,sans-serif;fill:#182c3b;font-size:12px}.title{font-size:21px;font-weight:700}.value{font-weight:700;fill:#8d360e}.note{font-size:11.5px}.d{stroke:#8d360e;stroke-width:1.4}.w{stroke:#526976;stroke-width:1}.hidden{stroke:#536e83;stroke-dasharray:5 3;fill:none}.exposed{stroke:#915c25;stroke-dasharray:1 4;fill:none}.case{fill:#c8e1eb;stroke:#254a5e;stroke-width:1.3}.rail{fill:#e9be91;stroke:#774219;stroke-width:1.3}</style>
 <rect x="1" y="1" width="560" height="363" rx="6" fill="#fff" stroke="#c3ccd1"/>
 <text x="18" y="29" class="title">${title}</text><text x="18" y="51">${thickness} actual case stock · side section at the cabinet front</text>
 <defs><clipPath id="crop-${width}-${stock}"><rect x="62" y="64" width="235" height="247"/></clipPath></defs>
 <g clip-path="url(#crop-${width}-${stock})">
   ${box(exposed, 'exposed')}${box(hidden, 'hidden')}${box(topBox, 'case')}${box(railBox, 'rail')}
 </g>
 ${ln(66, y(outside), 179, y(outside))}
 <text x="69" y="${y(outside) - 6}">Exterior case-top surface</text>
 ${ln(66, y(inside), 179, y(inside))}
 <text x="69" y="${y(inside) + 15}">Interior surface · underside</text>
 ${measured(outside, inside, 305, x(zEdge), 319, (y(outside) + y(inside)) / 2 + 4, thickness + ' actual top')}
 ${measured(inside, bottom, 333, x(zEdge) + 21, 350, y(bottom) + 22, actualReveal + ' in reveal · 1/2 in min')}
 ${ln(x(zEdge) + 21, y(bottom), 333, y(bottom))}
 <text x="350" y="${y(bottom) + 4}">Bottom edge of face-frame rail</text>
 ${ln(x(zEdge) + 13, y(railTop) + 4, 292, 70)}
 <text x="305" y="73">Face-frame top rail</text>
 <text x="90" y="${Math.min(300, y(bottom) + 46)}">Cabinet opening</text>
 <text class="note" x="18" y="332">${width === 6 ? 'Hidden side and back stop at the case top. Full-height exposed side takes a dado.' : 'Case top and both sides end flush with the rail. Rabbets seat the top for the crown nailer.'}</text>
 <text class="note" x="18" y="350">${jointDepth} in joint depth into side · side profiles behind section cut are dashed · rear edge cropped</text></svg>`;
}

if (output) {
  writeFileSync(join(output, 'CS-637 top rail sections.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>CS-637 top rail sections</title><style>body{margin:24px;font:15px Arial,sans-serif;background:#f1f5f6;color:#182c3b}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(562px,1fr));gap:14px;max-width:1140px}</style><h1>CS-637 · Top rail reveal</h1><p>Fictional cabinet sections drawn from generated case parts. Dimensions are in inches.</p><main>${svgCards.join('')}</main></html>`);
}
console.log(`${passed} CS-637 checks passed`);
