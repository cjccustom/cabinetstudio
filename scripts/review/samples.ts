// Fictional sample data for the standalone review build: no real customer, job, price list, account or
// connector address appears here. Built with the app's own model functions, so every record has the
// shape the app saves. Names, addresses and figures are invented; emails use example.com.
import { cabinetFromPreset, presets, sampleProject } from '../../src/model/defaults';
import { normalize } from '../../src/store';
import { addRoom, switchRoom, activeRoomId } from '../../src/model/rooms';
import { addAlt, altTabs, switchAlt } from '../../src/model/alternatives';
import { newDecision, choose } from '../../src/model/decisions';
import { newBench, newTable } from '../../src/model/furniture';
import { newDesign } from '../../src/model/furnitureDesign';
import { summarize } from '../../src/model/dashboard';
import { newExpense } from '../../src/model/ledger';
import { parsePlCsv, monthsFrom } from '../../src/model/finance';
import { newScenario } from '../../src/model/expansion';
import { newOrder, newItem } from '../../src/model/production';
import { jobKeyOf } from '../../src/model/procurement';
import { quoteTotals } from '../../src/model/client';
import type { Cabinet, Project, WallId } from '../../src/model/types';

const DAY = 864e5;
export const NOW = Date.parse('2026-11-20T15:00:00Z');
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);

const client = (first: string, last: string, town: string, extra: Record<string, unknown> = {}) => ({
  first, last, partner: '', location: town, address: `${10 + last.length} Sample Lane, ${town}`, phone: '555-0100', phone2: '', email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`,
  source: 'Website', scope: '', notes: '', measurements: [], todos: [], metOn: ymd(NOW - 40 * DAY), ...extra,
});

function place(list: [string, WallId, number, Partial<Cabinet>?][]): Cabinet[] {
  const cabs: Cabinet[] = [];
  for (const [id, wall, offset, patch] of list) cabs.push({ ...cabinetFromPreset(presets.find((x) => x.id === id)!, wall, offset, cabs), ...(patch ?? {}) });
  return cabs;
}

/** Benchmark 4's mudroom on its 102" wall: lockers at each end, two 33" benches between, 33" cubbies over the benches. Nothing overlaps. */
export const mudroom102 = () => place([['locker', 'back', 0], ['bench', 'back', 18, { width: 33 }], ['bench-drawers', 'back', 51, { width: 33 }], ['locker', 'back', 84], ['cubby-upper', 'back', 18, { width: 33 }], ['cubby-upper', 'back', 51, { width: 33 }]]);
/** Benchmark 4's mudroom as first published (CS-608): 48" benches and cubbies that overlap each other and the right locker. Kept as a negative fixture: it must block. */
export const mudroom102Overlapping = () => place([['locker', 'back', 0], ['bench', 'back', 18], ['bench-drawers', 'back', 54], ['locker', 'back', 84], ['cubby-upper', 'back', 18], ['cubby-upper', 'back', 54]]);

/** The sample job's mudroom as first published (CS-608): 48" benches and cubbies that overlap each other and the right locker on a 96" wall. Kept as a negative fixture: it must block. */
export const mudroom96Overlapping = () => place([['locker', 'back', 0], ['bench', 'back', 18], ['bench-drawers', 'back', 54], ['locker', 'back', 78], ['cubby-upper', 'back', 18], ['cubby-upper', 'back', 54]]);

/** The representative job: kitchen, pantry, mudroom and living-room built-ins, three design alternatives (one internal), client decisions. overlapping: the negative fixture, its mudroom as first published. */
export function multiRoom(overlapping = false): Project {
  let p = normalize(sampleProject());
  p = { ...p, name: 'Ellery residence: kitchen, pantry, mudroom and living room', projectId: 'review-ellery', roomName: 'Kitchen', client: client('Morgan', 'Ellery', 'Exampleton', { scope: 'Kitchen with a walk-in pantry, mudroom lockers and bench, bookcases either side of the living-room fireplace.' }) as never };
  const kitchen = activeRoomId(p);
  p = addRoom(p, 'Pantry', { width: 72, depth: 60, height: 96 });
  p = { ...p, cabinets: place([['tall-pantry', 'back', 0], ['tall-pantry', 'back', 24], ['tall-open', 'back', 48], ['base-door', 'left', 0], ['wall-2', 'left', 0]]) };
  p = addRoom(p, 'Mudroom', { width: 96, depth: 72, height: 96 });
  // The 96" wall: 18" lockers at each end, two 30" benches between, 30" cubbies over them (18 + 30 + 30 + 18)
  p = { ...p, cabinets: overlapping ? mudroom96Overlapping() : place([['locker', 'back', 0], ['bench', 'back', 18, { width: 30 }], ['bench-drawers', 'back', 48, { width: 30 }], ['locker', 'back', 78], ['cubby-upper', 'back', 18, { width: 30 }], ['cubby-upper', 'back', 48, { width: 30 }]]) };
  p = addRoom(p, 'Living room', { width: 168, depth: 180, height: 108 });
  p = { ...p, cabinets: place([['library-base', 'back', 0], ['library-upper', 'back', 0], ['mantel-electric', 'back', 48], ['library-base', 'back', 120], ['library-upper', 'back', 120]]) };
  p = switchRoom(p, kitchen);
  const A = altTabs(p)[0].id;
  p = { ...p, altName: 'Painted shaker' };
  p = addAlt(p, 'Stained walnut');
  const W = p.altId!;
  // The finish and what the doors are made of, changed together (as the app's finish picker does)
  p = { ...p, settings: { ...p.settings, finish: 'stain', woodSpecies: 'Walnut', doorMaterial: 'Walnut', pullFinish: 'unlacquered-brass' } };
  p = addAlt(p, 'Budget option (internal)');
  p = { ...p, settings: { ...p.settings, pullFinish: 'black' } };
  p = switchAlt(p, A);
  const hw = { ...newDecision('Hardware', ['Satin nickel knobs', 'Unlacquered brass pulls']), id: 'dec-hardware', deadline: ymd(NOW + 10 * DAY), affects: ['purchasing' as const] };
  hw.options[1].priceDelta = 450;
  const paint = { ...newDecision('Paint color', ['White Dove', 'Revere Pewter', 'Hale Navy (island only)']), id: 'dec-paint', deadline: ymd(NOW - 2 * DAY) };
  paint.options[2].priceDelta = 280;
  const bench = { ...newDecision('Mudroom bench cushion', ['No cushion', 'Upholstered cushion']), id: 'dec-cushion', required: false };
  bench.options[1].priceDelta = 320;
  p = { ...p, decisions: [hw, choose(paint, paint.options[0].id, 'Morgan Ellery', 'review', false, 'client', undefined, NOW - 5 * DAY).decision, bench], clientAlts: [A, W] };
  p = { ...p, presentation: { id: 'pres-review', title: 'Ellery residence: Design Presentation', altIds: [], pictureIds: [], show: { pictures: true, compare: true, scope: true, materials: true, pricing: true, options: true, elevations: true }, notes: 'You asked for a warmer kitchen with more drawers, a pantry that keeps the counters clear, and somewhere to drop bags and boots at the back door.', updatedAt: NOW } };
  return p;
}

/** A furniture-only job: a walnut dining table with sabre legs, arched aprons and mortise-and-tenon joinery, and a matching bench. */
export function furnitureJob(): Project {
  const base = normalize(sampleProject());
  const table = { ...newTable(), id: 'tbl-review', name: 'Walnut dining table', species: 'Walnut', length: 90, width: 40, leg: 'sabre', legSize: 2.75, apronArch: 1.25, stretchers: 'none', joinery: 'mortise-tenon', topAttach: 'buttons' } as never;
  const benchT = { ...newBench(), id: 'bench-review', name: 'Matching bench', species: 'Walnut', length: 72, width: 15, height: 18, leg: 'tapered4', legSize: 2, apron: 3, joinery: 'dowel', topAttach: 'figure8' } as never;
  return { ...base, name: 'Novak dining table and bench', projectId: 'review-novak', cabinets: [], room: { width: 180, depth: 160, height: 96 }, furniture: [table, benchT], client: client('Riley', 'Novak', 'Sampleford') as never };
}

/** A small single-room job, signed and in production, for the business records. */
export function vanityJob(): Project {
  const base = normalize(sampleProject());
  return { ...base, name: 'Okafor primary bath vanity', projectId: 'review-okafor', room: { width: 96, depth: 84, height: 96 }, cabinets: place([['base-3dr', 'back', 0], ['base-sink', 'back', 18], ['base-sink', 'back', 54], ['base-3dr', 'back', 90 - 18]]), client: client('Avery', 'Okafor', 'Testburg') as never };
}

/** The shop's records: jobs, two weeks of clock entries, costs, purchases, a CNC log, orders, the P&L baseline, scenarios, owner settings, and summaries of past and open jobs. */
export function shopStore(projects: Project[]) {
  const [ellery, novak, okafor] = projects;
  const jobs = {
    'job-ellery': { id: 'job-ellery', name: 'Ellery residence', client: 'Morgan Ellery', quote: quoteTotals(ellery).total, materials: 21400, estHours: 260, status: 'active', jobKey: jobKeyOf(ellery), createdAt: NOW - 30 * DAY },
    'job-novak': { id: 'job-novak', name: 'Novak dining table', client: 'Riley Novak', quote: quoteTotals(novak).total, materials: 2300, estHours: 62, status: 'active', jobKey: jobKeyOf(novak), createdAt: NOW - 20 * DAY },
    'job-okafor': { id: 'job-okafor', name: 'Okafor vanity', client: 'Avery Okafor', quote: quoteTotals(okafor).total, materials: 1900, estHours: 38, status: 'active', jobKey: jobKeyOf(okafor), createdAt: NOW - 45 * DAY },
    'job-quinn': { id: 'job-quinn', name: 'Quinn office built-ins', client: 'Sam Quinn', quote: 14200, materials: 3900, estHours: 70, status: 'done', jobKey: 'review-quinn', costingDone: true, createdAt: NOW - 120 * DAY },
  };
  const entries: Record<string, unknown> = {};
  const plan: [string, string, number][] = [['job-okafor', 'Casework', 4], ['job-okafor', 'Finishing', 3], ['job-novak', 'Milling', 5], ['job-novak', 'Design & layout', 2], ['job-ellery', 'Engineering', 3], ['job-ellery', 'CNC setup', 1.5], ['job-okafor', 'Install', 4], ['job-ellery', 'Estimating', 1]];
  let n = 0;
  for (let d = 14; d >= 1; d--) {
    const day = new Date(NOW - d * DAY); if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
    let t = Date.parse(`${ymd(day.getTime())}T12:00:00Z`);
    for (let k = 0; k < 3; k++) { const [jobId, phase, h] = plan[(d + k) % plan.length]; const id = `time-r${++n}`; entries[id] = { id, jobId, phase, start: t, end: t + h * 36e5 * 0.6 }; t += h * 36e5 * 0.6 + 15 * 6e4; }
  }
  const expenses = Object.fromEntries([
    newExpense(jobKeyOf(okafor), { id: 'exp-r1', kind: 'material', amount: 1240, date: ymd(NOW - 30 * DAY), vendor: 'Sample Plywood Co.', note: 'Maple plywood and edge banding' }),
    newExpense(jobKeyOf(okafor), { id: 'exp-r2', kind: 'material', amount: 410, date: ymd(NOW - 25 * DAY), vendor: 'Fictional Hardware Supply', note: 'Hinges and slides' }),
    newExpense(jobKeyOf(novak), { id: 'exp-r3', kind: 'material', amount: 1850, date: ymd(NOW - 12 * DAY), vendor: 'Example Hardwoods', note: '8/4 and 6/4 walnut' }),
    newExpense(jobKeyOf(ellery), { id: 'exp-r4', kind: 'subcontract', amount: 2600, due: ymd(NOW + 20 * DAY), vendor: 'Demo Painting LLC', note: 'Spray finish, kitchen doors (owed)' }),
  ].map((e) => [e.id, { ...e, createdAt: NOW - 10 * DAY }]));
  const purchases = {
    'pur-r1': { id: 'pur-r1', jobKey: jobKeyOf(ellery), jobName: 'Ellery residence', supplier: 'Sample Door Shop', fingerprint: 'review', altName: 'Painted shaker', status: 'ordered', orderedOn: ymd(NOW - 3 * DAY), expectedOn: ymd(NOW + 18 * DAY), createdAt: NOW - 3 * DAY, items: [{ key: 'doors', desc: 'Shaker doors, paint grade, 38 pieces', qty: 38, unit: 'ea', estCost: 4180 }, { key: 'fronts', desc: 'Drawer fronts, 22 pieces', qty: 22, unit: 'ea', estCost: 1540 }] },
  };
  const runs = Object.fromEntries([1, 2, 3, 5, 8].map((d, i) => [`run-r${i}`, { id: `run-r${i}`, jobId: i % 2 ? 'job-ellery' : 'job-okafor', start: NOW - d * DAY, end: NOW - d * DAY + (40 + i * 7) * 6e4, attended: i % 2 === 0, sheets: 3 + i, program: `Sample program ${i + 1}` }]));
  const o = newOrder({ id: 'ord-r1', customer: 'Demo Builders LLC (fictional)', customerType: 'contractor', kind: 'cnc', status: 'quote', due: ymd(NOW + 35 * DAY), quotedOn: ymd(NOW - 4 * DAY), notes: 'Cut and drill only: 12 sheets of prefinished maple, customer assembles.', createdAt: NOW - 4 * DAY });
  const orders = { [o.id]: { ...o, items: [{ ...newItem('Cabinet parts, cut and bored'), id: 'it-r1', qty: 12, materialCost: 95, sheets: 1, cncMinutes: 18, laborMinutes: 10 }] } };
  const CSV = `Profit and Loss,,,,,,
,Jun 2026,Jul 2026,Aug 2026,Sep 2026,Oct 2026,Total
Income,,,,,,
   Sales,"38,000.00","42,500.00","35,200.00","47,800.00","51,300.00","214,800.00"
Total for Income,38000,42500,35200,47800,51300,214800
Cost of Goods Sold,,,,,,
   Job Materials,11800,13300,10400,15100,16000,66600
   Subcontractors,2400,1800,2100,2900,3300,12500
Total for Cost of Goods Sold,14200,15100,12500,18000,19300,79100
Gross Profit,23800,27400,22700,29800,32000,135700
Expenses,,,,,,
   Payroll Expenses,,,,,,
      Officer Wages,6000,6000,6000,6000,6000,30000
      Officer Payroll Taxes,460,460,460,460,460,2300
   Total for Payroll Expenses,6460,6460,6460,6460,6460,32300
   Rent,2400,2400,2400,2400,2400,12000
   Insurance,620,620,620,620,620,3100
   Utilities,540,510,560,600,690,2900
   Tools and Equipment,900,300,1500,400,700,3800
   Depreciation Expense,750,750,750,750,750,3750
   Interest Expense,210,205,200,195,190,1000
Total for Expenses,11880,11245,12490,11425,11810,58850
Net Operating Income,11920,16155,10210,18375,20190,76850
Net Income,11920,16155,10210,18375,20190,76850
`;
  const pl = parsePlCsv(CSV);
  const baseline = { source: 'csv', importedAt: NOW - 6 * DAY, basis: 'Accrual', months: monthsFrom(pl, {}, { '2026-06': 3000, '2026-07': 3000, '2026-08': 2000, '2026-09': 4000, '2026-10': 4000 }), classes: {}, pl };
  const scenarios = { 'scn-r1': { ...newScenario('scn-r1'), name: 'Hire a second cabinetmaker' } };
  const owner = { hoursPerWeek: 50 };
  // Summaries: the open and past jobs the dashboard, pipeline and sales reports read
  const past = (name: string, key: string, stage: string, value: number, daysAgo: number, source: string, presented = 0) => {
    const q = { ...normalize(sampleProject()), name, projectId: key, client: client(name.split(' ')[0], name.split(' ')[1] ?? 'Sample', 'Exampleton', { source }) as never, ...(presented ? { presentations: [{ at: NOW - (daysAgo + 2) * DAY, how: 'in person' as const, altIds: ['alt-1', 'alt-2'].slice(0, presented), optionNames: [], pictures: 4, ai: 0, threeD: true }] } : {}) };
    const s = summarize(q, stage as never, NOW - daysAgo * DAY);
    return { ...s, quoteTotal: value };
  };
  const summaries = Object.fromEntries([
    summarize(ellery, 'quote' as never, NOW - 2 * DAY), summarize(novak, 'sold' as never, NOW - 5 * DAY), summarize(okafor, 'progress' as never, NOW - 1 * DAY),
    past('Quinn office', 'review-quinn', 'completed', 14200, 60, 'Referral', 1), past('Harper closet', 'review-harper', 'notsold', 8900, 75, 'Website', 1), past('Lane kitchen', 'review-lane', 'completed', 52000, 150, 'Houzz', 2), past('Diaz mudroom', 'review-diaz', 'notsold', 6100, 40, 'Website'), past('Moreau library', 'review-moreau', 'sold', 23500, 25, 'Referral', 2),
  ].map((s) => [s.jobKey, s]));
  return { jobs, entries, todos: {}, timer: null, rate: 75, prices: {}, parts: {}, furniture: Object.fromEntries([newDesign('dining'), newDesign('nightstand'), newDesign('bed')].map((d, i) => [d.id, { ...d, name: ['Trestle dining table (sample)', 'Two-drawer nightstand (sample)', 'Queen platform bed (sample)'][i], updatedAt: NOW - i * DAY }])), cabinets: {}, offcuts: {}, machine: null, height: null, expected: {}, purchases, expenses, summaries, plans: {}, costs: null, capacity: null, runs, orders, scenarios, owner, baseline };
}

export function samples() {
  const projects = [multiRoom(), furnitureJob(), vanityJob()];
  return { projects, shop: shopStore(projects) };
}
