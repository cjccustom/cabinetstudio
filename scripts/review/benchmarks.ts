// Engineering and estimating benchmarks for independent verification (Phase 6, group 11): ten fictional
// projects, each written out as
//   project.json          the Cabinet Studio design file (open it in the app: Project file → Open)
//   inputs.md             the inputs, readable: dimensions, construction, materials, hardware, joinery,
//                         and every shop and pricing setting the calculation uses
//   outputs/*.csv|json    what Cabinet Studio calculates: components with finished (and rough) sizes,
//                         sheet goods and their layouts, solid wood board feet, the cut list, hardware,
//                         joinery, material costs, labor hours, manufacturing cost and selling price,
//                         and the design checks
//   drawings/*.html       customer, shop and installation sets (cabinetry), engineering sets (furniture)
// Nothing here computes "expected" answers: the outputs are the app's, for a reviewer to check by hand.
// The pricing is the app's built-in standards as configured: benchmark assumptions, not a quote.
//   npm run review:benchmarks   (writes review-build/benchmarks)
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cabinetFromPreset, presets, sampleProject } from '../../src/model/defaults';
import { normalize } from '../../src/store';
import { priceQuote, quoteOf } from '../../src/model/quote';
import type { Reconciliation } from '../../src/model/costReconciliation';
import { buildParts } from '../../src/model/parts';
import { resolveEnds } from '../../src/model/layout';
import { roomProjects } from '../../src/model/rooms';
import { cutStock, defaultCutlist, optimizerParts } from '../../src/model/cutlist';
import { optimize } from '../../src/model/optimizer';
import { ffStockOf, faceFrameNeeds, faceFramePieces, woodNeeds, woodPieces } from '../../src/model/faceframe';
import { hardwareOrder } from '../../src/model/hardware';
import { designChecks } from '../../src/model/validate';
import { customerSet, drawingsOf, installSet, setDocument, shopSet, sheetCss } from '../../src/drawings/sheets';
import { furnitureOf, tableChecks } from '../../src/model/furniture';
import { bedParts, bedsOf, bedSize, newBed } from '../../src/model/bed';
import { caseParts, casesOf, newCase } from '../../src/model/casePiece';
import { engineer } from '../../src/model/joinery';
import { engineerBed, engineerCase } from '../../src/model/pieceEngineering';
import { engineeringHtml } from '../../src/drawings/furnitureEng';
import { pieceEngineeringHtml } from '../../src/drawings/pieceEngineeringDoc';
import { furnitureJob, mudroom102, multiRoom } from './samples';
import { reconcile } from '../../src/model/costReconciliation';
import { reconciliationMd } from './costReport';
import type { Cabinet, Project, WallId } from '../../src/model/types';

const OUT = resolve('review-build/benchmarks');
const COMPANY = ['Fictional benchmark shop'];
const csv = (rows: (string | number | boolean | undefined | null)[][]) => rows.map((r) => r.map((v) => { const s = v == null ? '' : typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n') + '\n';
const json = (o: unknown) => JSON.stringify(o, null, 1);
const place = (list: [string, WallId, number, Partial<Cabinet>?][]): Cabinet[] => { const cabs: Cabinet[] = []; for (const [id, wall, off, patch] of list) cabs.push({ ...cabinetFromPreset(presets.find((x) => x.id === id)!, wall, off, cabs), ...(patch ?? {}) }); return cabs; };
const base = (name: string, id: string, room: Project['room'], cabinets: Cabinet[], settings: Partial<Project['settings']> = {}): Project => {
  const p = normalize(sampleProject());
  return { ...p, name, projectId: id, room, cabinets, settings: { ...p.settings, ...settings }, client: { first: 'Benchmark', last: id } as never };
};

/** The ten benchmarks: fictional, deterministic. */
function benchmarks(): { id: string; title: string; what: string; p: Project }[] {
  const empty = { width: 144, depth: 144, height: 96 };
  const novak = furnitureJob();
  return [
    { id: '01-frameless-base', title: 'Basic frameless cabinet', what: 'One 30" frameless base cabinet: a drawer over two doors, one adjustable shelf, paint grade.', p: base('Benchmark 1: frameless base', 'bm-01', { width: 60, depth: 60, height: 96 }, place([['base-1dr2', 'back', 0]]), { construction: 'frameless', hingeType: 'cliptop' } as never) },
    { id: '02-inset-face-frame', title: 'Inset face-frame cabinet with doors and drawers', what: 'A 30" face-frame base cabinet with inset doors and a drawer, and an 18" three-drawer base beside it, stain grade.', p: base('Benchmark 2: inset face frame', 'bm-02', { width: 72, depth: 60, height: 96 }, place([['base-1dr2', 'back', 0], ['base-3dr', 'back', 30]]), { construction: 'faceframe', doorMount: 'inset', finish: 'stain', woodSpecies: 'Cherry', doorMaterial: 'Cherry' } as never) },
    { id: '03-bookcase-assembly', title: 'Multi-cabinet bookcase assembly', what: 'Three library bases with bookcase uppers across a 90" wall.', p: base('Benchmark 3: bookcase wall', 'bm-03', { width: 96, depth: 120, height: 96 }, place([['library-base', 'back', 0], ['library-base', 'back', 30], ['library-base', 'back', 60], ['library-upper', 'back', 0], ['library-upper', 'back', 30], ['library-upper', 'back', 60]])) },
    { id: '04-mudroom', title: 'Mudroom assembly', what: 'Two 18" lockers either side of a 33" bench base and a 33" drawer bench, with 33" open cubbies above, across a 102" wall (18 + 33 + 33 + 18).', p: base('Benchmark 4: mudroom', 'bm-04', { width: 102, depth: 72, height: 96 }, mudroom102()) },
    { id: '05-fireplace-surround', title: 'Fireplace surround (architectural millwork)', what: 'A mantel for an existing wood-burning firebox, with library bases and bookcase uppers either side.', p: base('Benchmark 5: fireplace wall', 'bm-05', { width: 168, depth: 180, height: 108 }, place([['library-base', 'back', 0], ['library-upper', 'back', 0], ['mantel-wood', 'back', 48], ['library-base', 'back', 120], ['library-upper', 'back', 120]])) },
    { id: '06-stain-grade-buffet', title: 'Stain-grade freestanding buffet', what: 'A 66" cherry sideboard: drawers over doors, frame-and-panel doors, stain grade (veneer plywood case, solid frames).', p: { ...base('Benchmark 6: buffet', 'bm-06', empty, []), cases: [{ ...newCase('sideboard'), id: 'case-bm6', name: 'Cherry buffet', grade: 'stain', species: 'Cherry', frontStyle: 'shaker', finish: 'clear' }] } },
    { id: '07-table-and-bench', title: 'Solid wood dining table and matching bench', what: 'A 90" walnut table (sabre legs, arched aprons, mortise and tenon, buttons) and a 72" bench (four-sided tapered legs, dowels, figure-8s).', p: { ...base('Benchmark 7: table and bench', 'bm-07', empty, []), furniture: novak.furniture } },
    { id: '08-bed', title: 'Bed assembly', what: 'A queen frame bed in solid white oak: panel headboard and footboard, side rails on mortised bed-rail hooks, slats, a center support.', p: { ...base('Benchmark 8: bed', 'bm-08', empty, []), beds: [{ ...newBed(), id: 'bed-bm8', name: 'Oak queen bed', style: 'frame', grade: 'solid', species: 'White oak', headboard: 'panel', footboard: true, finish: 'oil' }] } },
    { id: '09-solid-dresser', title: 'Freestanding case furniture', what: 'A solid walnut dresser: dovetailed case, web frames, dovetailed drawers, the top on figure-8s.', p: { ...base('Benchmark 9: dresser', 'bm-09', empty, []), cases: [{ ...newCase('dresser'), id: 'case-bm9', name: 'Walnut dresser', grade: 'solid', species: 'Walnut', finish: 'oil', solidMethod: 'traditional' }] } },
    { id: '10-multi-room', title: 'Multi-room cabinetry project', what: 'The Ellery residence: kitchen, pantry, mudroom and living-room built-ins, with alternatives (the first is benchmarked).', p: multiRoom() },
  ];
}

function inputsMd(b: { title: string; what: string; p: Project }): string {
  const p = b.p;
  const rows = (o: Record<string, unknown>) => Object.entries(o).filter(([, v]) => v !== undefined && typeof v !== 'object').map(([k, v]) => `| ${k} | ${String(v)} |`).join('\n');
  const cabs = roomProjects(p).flatMap((r) => r.cabinets.map((c) => `| ${r.roomName ?? 'Room'} | ${c.name} | ${c.wall} | ${c.width} | ${c.height} | ${c.depth} | ${c.elevation} | ${c.rows.map((x) => `${x.type}${x.count ? `×${x.count}` : ''}`).join(' / ')} |`));
  const furn = [...furnitureOf(p).map((t) => `| Table/bench | ${t.name} | ${t.length} × ${t.width} × ${t.height} | ${t.species} | top ${t.top}; legs ${t.leg} ${t.legSize}; apron ${t.apron}${t.apronArch ? `, arched ${t.apronArch}` : ''}; joinery ${t.joinery ?? 'mortise-tenon'}; top attach ${t.topAttach ?? 'buttons'}; finish ${t.finish} |`),
    ...bedsOf(p).map((x) => `| Bed | ${x.name} | ${bedSize(x).W.toFixed(2)} × ${bedSize(x).L.toFixed(2)} (mattress ${x.mattress}) | ${x.species} (${x.grade}) | style ${x.style}; headboard ${x.headboard} ${x.headH}; footboard ${x.footboard}; rails ${x.railJoint ?? 'hooks'}; finish ${x.finish} |`),
    ...casesOf(p).map((x) => `| Case | ${x.name} | ${x.width} × ${x.depth} × ${x.height} | ${x.species} (${x.grade}) | rows ${x.rows.map((r) => `${r.type}${r.split > 1 ? `×${r.split}` : ''}`).join('/')}; fronts ${x.fronts} ${x.frontStyle}; base ${x.base} ${x.baseH}; case joinery ${x.caseJoinery ?? (x.grade === 'solid' ? 'dovetail' : 'dado-rabbet')}; drawers ${x.drawerJoinery ?? 'dovetail'}; finish ${x.finish} |`)];
  return `# ${b.title}

${b.what}

All records are fictional. Dimensions are inches. The pricing settings are Cabinet Studio's standards as configured in this build: **benchmark assumptions, not a quote to any customer**.

${cabs.length ? `## Room${roomProjects(p).length > 1 ? 's' : ''} and cabinets

${roomProjects(p).map((r) => `- ${r.roomName ?? 'Room'}: ${r.room.width} W × ${r.room.depth} D × ${r.room.height} H`).join('\n')}

| Room | Cabinet | Wall | Width | Height | Depth | Off the floor | Rows (top to bottom) |
|---|---|---|---|---|---|---|---|
${cabs.join('\n')}
` : ''}${furn.length ? `## Furniture

| Kind | Name | Size | Wood | Construction |
|---|---|---|---|---|
${furn.join('\n')}
` : ''}
## Shop standards (construction, materials, reveals, face frames, hardware)

| Setting | Value |
|---|---|
${rows(p.settings as unknown as Record<string, unknown>)}

## Pricing settings (labor rates, markups, finishing, allowances)

| Setting | Value |
|---|---|
${rows(quoteOf(p) as unknown as Record<string, unknown>)}

The complete settings, including nested ones (price books, per-item overrides), are in \`project.json\`.
`;
}

(() => {
  mkdirSync(OUT, { recursive: true });
  const index: string[] = [];
  const recon: { id: string; title: string; R: Reconciliation }[] = [];
  for (const b of benchmarks()) {
    const dir = resolve(OUT, b.id);
    mkdirSync(resolve(dir, 'outputs'), { recursive: true });
    mkdirSync(resolve(dir, 'drawings'), { recursive: true });
    const p = b.p;
    writeFileSync(resolve(dir, 'project.json'), json(p));
    writeFileSync(resolve(dir, 'inputs.md'), inputsMd(b));
    const out = (name: string, data: string) => writeFileSync(resolve(dir, 'outputs', name), data);
    // Estimate: every hour and material line, the groups' prices, the totals; cost apart from price
    const q = priceQuote(p);
    // CS-605: what each figure is, and every part of the manufacturing cost (the finisher, the electrician and extras included)
    const R = reconcile(p);
    const qs = quoteOf(p);
    out('estimate.json', json({ note: 'Cabinet Studio’s calculation (benchmark assumptions). manufacturingCost = materials with purchase tax + every hour (shop, install, delivery, additional work) at the labor cost + the finisher’s and the electrician’s cost to the shop + additional work’s flat amounts and taxed materials: the total estimated direct project cost, no overhead. sellingPrice = the customer price. See cost-reconciliation.md for the itemized account.', definitions: R.definitions, totals: { sellingPrice: q.total, calculatedBeforeAdjustments: q.calculated, workload: q.workloadAmount, manufacturingCost: q.cost, materialCost: q.materialCost, tax: q.tax, shopHours: q.shopHours, installHours: q.installHours, laborCost: qs.laborCost, billRate: qs.billRate, painterPrice: q.painter, painterCost: R.items.filter((x) => x.category === 'finishing' && x.label === 'Finisher').reduce((t, x) => t + x.amount, 0), electricianPrice: q.electrician, electricianCost: qs.electrician ?? 0, extrasCost: qs.extras.reduce((t, e) => t + e.amount, 0), complete: R.complete }, groups: q.groups, hours: q.hours, materials: q.materials, extras: q.extras }));
    out('cost-reconciliation.json', json(R));
    writeFileSync(resolve(dir, 'cost-reconciliation.md'), reconciliationMd(b.title, R));
    recon.push({ id: b.id, title: b.title, R });
    out('labor.csv', csv([['Group', 'Line', 'Qty', 'Hours each', 'Hours', 'Install'], ...q.hours.map((h) => [h.group, h.label, h.qty, h.each, h.hours, !!h.install])]));
    out('materials.csv', csv([['Group', 'Line', 'Cost', 'Detail', 'Status'], ...q.materials.map((m) => [m.group, m.label, m.cost, m.detail, m.missing ? 'missing' : m.excluded ? 'excluded' : m.status ?? 'estimate'])]));
    // Cabinetry: components, cut list, sheets, solid wood, hardware
    const rooms = roomProjects(p).filter((r) => r.cabinets.length);
    if (rooms.length) {
      out('components.csv', csv([['Room', 'Cabinet', 'Part', 'Role', 'Material', 'Sheet', 'Species', 'Length', 'Width', 'Thickness', 'Cut in shop', 'Ordered as', 'Note'], ...rooms.flatMap((r) => r.cabinets.flatMap((c) => buildParts(c, r.settings, resolveEnds(r.room, r.cabinets, c)).map((x) => [r.roomName ?? 'Room', c.name, x.name, x.role, x.material, x.sheet, x.species, x.length, x.width, x.thickness, x.cut, x.order ? `${x.order.item} ${x.order.w}×${x.order.h}${x.order.d ? `×${x.order.d}` : ''} ${x.order.spec}` : '', x.note])))]));
      const sheets: unknown[] = [];
      const cut: (string | number | boolean | undefined)[][] = [['Room', 'Label', 'Material', 'Length (with grain)', 'Width', 'Grain matters', 'Edge band (long edges)']];
      for (const r of rooms) {
        const data = r.cutlist ?? defaultCutlist(r);
        const parts = optimizerParts(r, data);
        for (const x of parts) cut.push([r.roomName ?? 'Room', x.label, x.material, x.length, x.width, x.grain, (x as { band?: number }).band]);
        const res = optimize(parts, cutStock(r, data, parts), data.options);
        sheets.push({ room: r.roomName ?? 'Room', kerf: data.options, materials: res.map((m) => ({ material: m.material, sheets: m.sheets.length, stock: [...new Set(m.sheets.map((s) => `${(s as { stock: { length: number; width: number } }).stock.length}×${(s as { stock: { length: number; width: number } }).stock.width}`))], unplaced: m.unplaced.map((u) => u.label) })) });
      }
      out('cutlist.csv', csv(cut));
      out('sheets.json', json({ note: 'Sheets used per material, from the app’s optimizer (layouts in the app’s Sheet cutlist tab).', rooms: sheets }));
      const wood = rooms.flatMap((r) => woodPieces(r));
      const ff = rooms.flatMap((r) => faceFramePieces(r));
      const stock = ffStockOf(p);
      out('solid-wood.json', json({ note: 'Solid wood: face frame stock (by width groups, boards to buy) and other solid parts (by rough thickness): net, rough and to-buy board feet as Cabinet Studio figures them.', faceFrame: ff.length ? faceFrameNeeds(ff, stock) : null, otherSolid: woodNeeds(wood, stock), stockSettings: stock }));
      const hw = hardwareOrder(p);
      out('hardware.csv', csv([['Group', 'Part', 'Use', 'Qty', 'Each', 'Total'], ...hw.lines.map((l) => [l.group, l.part.part, l.use, l.qty, l.each, l.total])]));
      out('validation.json', json({ designChecks: designChecks(p), hardwareProblems: hw.problems, hardwareNotes: hw.notes }));
      for (const [kind, fn] of [['customer', customerSet], ['shop', shopSet], ['install', installSet]] as const) {
        const d = drawingsOf(rooms[0]);
        writeFileSync(resolve(dir, 'drawings', `${kind}-set.html`), setDocument(`${b.title}: ${kind} set`, fn(rooms[0], d), d.paper).replace('</head>', `<style>${sheetCss}</style></head>`));
      }
    }
    // Furniture: engineering (components finished and rough, joints, hardware, movement, checks, labor) and its sets
    const eng: unknown[] = [];
    for (const t of furnitureOf(p)) { const e = engineer(t); eng.push({ piece: t.name, kind: 'table', engineering: e, designChecks: tableChecks(t) }); writeFileSync(resolve(dir, 'drawings', `${t.name} - engineering set.html`), engineeringHtml(t, { company: COMPANY, job: p.name })); }
    for (const x of bedsOf(p)) { const e = engineerBed(x, p); eng.push({ piece: x.name, kind: 'bed', engineering: e }); writeFileSync(resolve(dir, 'drawings', `${x.name} - engineering set.html`), pieceEngineeringHtml({ kind: 'bed', name: x.name, size: `${bedSize(x).W.toFixed(2)} × ${bedSize(x).L.toFixed(2)}`, species: x.species, parts: bedParts(x), e, company: COMPANY, job: p.name })); }
    for (const x of casesOf(p)) { const e = engineerCase(x, p); eng.push({ piece: x.name, kind: 'case', engineering: e }); writeFileSync(resolve(dir, 'drawings', `${x.name} - engineering set.html`), pieceEngineeringHtml({ kind: 'case', name: x.name, size: `${x.width} × ${x.depth} × ${x.height}`, species: x.species, parts: caseParts(x), e, company: COMPANY, job: p.name })); }
    if (eng.length) {
      out('furniture-engineering.json', json({ note: 'Engineering is geometry and rules of thumb, not an engineering rating. Hours are an engineering estimate shown beside the shop’s standards; the price uses the standards.', pieces: eng }));
      // Beds and case pieces: their manufacturing components (pieceConstruction.ts), each with its mark, assembly, hand, material and machining; tables: their parts as before
      type Row = { piece: string; kind: string; engineering: { components: { mark?: string; assembly?: string; hand?: string; material?: string; machining?: string[]; name: string; qty: number; finished: { l: number; w: number; t: number }; rough: { l: number; w: number; t: number; nominal: string }; bfEach: number; grain: string; joints: string[] }[]; construction?: { assemblies: { name: string; qty: number; kind?: string; w?: number; h?: number; hand?: string }[]; notDetailed: string[] }; cost?: { lines: { label: string; cost: number; detail: string; missing?: string }[]; total: number; note: string } } };
      out('furniture-components.csv', csv([['Piece', 'Mark', 'Component', 'Assembly', 'Hand', 'Qty', 'Finished L', 'Finished W', 'Finished T', 'Rough L', 'Rough W', 'Rough T', 'Stock', 'BF each', 'Material', 'Grain', 'Machining', 'Joints'], ...(eng as Row[]).flatMap((x) => x.engineering.components.map((c) => [x.piece, c.mark ?? '', c.name, c.assembly ?? '', c.hand ?? '', c.qty, c.finished.l, c.finished.w, c.finished.t, c.rough.l, c.rough.w, c.rough.t, c.rough.nominal, c.bfEach, c.material ?? '', c.grain, (c.machining ?? []).join('; '), c.joints.join(' ')]))]));
      const built = (eng as Row[]).filter((x) => x.engineering.construction);
      if (built.length) {
        out('furniture-assemblies.csv', csv([['Piece', 'Assembly', 'Qty', 'Kind', 'Front W', 'Front H', 'Hinged'], ...built.flatMap((x) => x.engineering.construction!.assemblies.map((a) => [x.piece, a.name, a.qty, a.kind ?? '', a.w ?? '', a.h ?? '', a.hand ?? '']))]));
        out('furniture-manufacturing-cost.csv', csv([['Piece', 'Line', 'Cost', 'Detail', 'Missing'], ...built.flatMap((x) => [...x.engineering.cost!.lines.map((l) => [x.piece, l.label, l.cost, l.detail, l.missing ?? '']), [x.piece, 'Total (internal: not the selling price)', x.engineering.cost!.total, x.engineering.cost!.note, x.engineering.construction!.notDetailed.join('; ')]])]));
      }
      out('furniture-hardware.csv', csv([['Piece', 'Item', 'Qty', 'Spec', 'For'], ...(eng as { piece: string; engineering: { fasteners: { name: string; qty: number; spec: string; for: string }[] } }[]).flatMap((x) => x.engineering.fasteners.map((f) => [x.piece, f.name, f.qty, f.spec, f.for]))]));
      out('furniture-joinery.csv', csv([['Piece', 'Joint', 'Kind', 'From', 'Into', 'Count', 'Detail', 'Fit clearance', 'Minutes each'], ...(eng as { piece: string; engineering: { joints: { id: string; kind: string; label: string; from: string; into: string; count: number; detail: string; clearance: number; minutesEach: number }[] } }[]).flatMap((x) => x.engineering.joints.map((j) => [x.piece, `${j.id} ${j.label}`, j.kind, j.from, j.into, j.count, j.detail, j.clearance, j.minutesEach]))]));
    }
    index.push(`| ${b.id} | ${b.title} | ${b.what} | ${q.total.toLocaleString('en-US')} | ${q.shopHours.toFixed(1)} + ${q.installHours.toFixed(1)} |`);
  }
  // One table across the ten (6.3): the direct cost by its parts, the price, the profit, and what's incomplete
  const sum = (R: Reconciliation, ...ids: string[]) => R.categories.filter((c) => ids.includes(c.id)).reduce((t, c) => t + c.amount, 0);
  const m0 = (v: number) => Math.round(v).toLocaleString('en-US');
  writeFileSync(resolve(OUT, 'COST-RECONCILIATION.md'), `# Cost reconciliation: the ten benchmarks

Each benchmark's \`cost-reconciliation.md\` has every item, its price status and basis. The arithmetic can be reproduced from \`outputs/estimate.json\` and \`inputs.md\` alone: see \`docs/development/verify-costs.py\`. Benchmark pricing assumptions; no overhead rate is set in the benchmarks, so overhead is shown as not set.

| Benchmark | Materials (sheet, solid, hardware, consumables) | Tax | Labor (shop, install, delivery) | Subcontractors | Other direct | Direct cost | Selling price | Gross profit | Margin | Complete |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
${recon.map(({ id, R }) => `| ${id} | ${m0(sum(R, 'sheet', 'solid', 'hardware', 'consumables'))} | ${m0(sum(R, 'tax'))} | ${m0(sum(R, 'shopLabor', 'installLabor', 'delivery'))} | ${m0(sum(R, 'finishing', 'electrical', 'otherSubs'))} | ${m0(sum(R, 'otherDirect'))} | ${m0(R.directCost)} | ${m0(R.price)} | ${R.complete ? '' : 'at most '}${m0(R.grossProfit)} | ${R.complete ? '' : 'at most '}${(R.grossMargin * 100).toFixed(1)}% | ${R.complete ? 'yes' : 'no: ' + R.incomplete.map((x) => x.label).join('; ')} |`).join('\n')}
`);
  writeFileSync(resolve(OUT, 'README.md'), `# Engineering and estimating benchmarks

Ten fictional projects for independent verification. Each folder holds:

- \`project.json\`: the Cabinet Studio design file. Open it in the app with Project file → Open.
- \`inputs.md\`: the inputs, readable. Dimensions, construction, materials, hardware and joinery, plus every shop and pricing setting the calculation uses.
- \`outputs/\`: what Cabinet Studio calculates, as CSV and JSON:
  - components with finished (and, for furniture, rough) sizes;
  - the cut list, and sheets used per material;
  - solid wood board feet, and hardware;
  - joinery (furniture);
  - every labor and material line, the manufacturing cost, and the selling price;
  - the design checks.
- \`drawings/\`: customer, shop and installation sets (cabinetry), and engineering sets (furniture).

**How to use them:** work out the expected results independently from \`inputs.md\` (and \`project.json\` for anything nested), then compare with \`outputs/\`. Nothing here was generated as an "expected answer"; the outputs are Cabinet Studio's own results under test.

**Pricing:** the labor rates, markups, material prices and allowances are Cabinet Studio's standards as configured in this build. They are benchmark assumptions, not a quote to any customer. In \`estimate.json\`, \`manufacturingCost\` (materials with tax, every hour at the labor cost, the finisher, the electrician and extras: the direct cost, itemized in \`cost-reconciliation.md\`) is separate from \`sellingPrice\`.

**Furniture engineering:** it is geometry and rules of thumb, not an engineering rating. Its hours are an engineering estimate shown beside the shop's standards, which set the price.

| Folder | Benchmark | What | Selling price ($) | Shop + install hours |
|---|---|---|---|---|
${index.join('\n')}
`);
  console.log(`Benchmarks written to review-build/benchmarks (${index.length})`);
})();
