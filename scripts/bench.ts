// Repeatable timings for the core calculations on synthetic projects (no customer data): the sample
// kitchen, a three-room job made from it, and a stress job with five times the cabinets in one room.
// Run with `npm run bench`. Numbers are milliseconds per run (median of several), plus the design file's size.
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { priceQuote } from '../src/model/quote';
import { designChecks } from '../src/model/validate';
import { designFingerprint } from '../src/model/revisions';
import { optimize } from '../src/model/optimizer';
import { cutStock, defaultCutlist, optimizerParts } from '../src/model/cutlist';
import { drawingsOf, jobCustomerSet, shopSet } from '../src/drawings/sheets';
import { addRoom } from '../src/model/rooms';
import type { Project } from '../src/model/types';

const kitchen = normalize(sampleProject());
let threeRooms: Project = kitchen;
for (const name of ['Pantry', 'Mudroom']) {
  const n = addRoom(threeRooms, name);
  threeRooms = { ...n, cabinets: kitchen.cabinets.map((c) => ({ ...c, id: `${name}-${c.id}`, name: `${name[0]}${c.name}` })) };
}
const stress: Project = { ...kitchen, room: { ...kitchen.room, width: kitchen.room.width * 6 }, cabinets: Array.from({ length: 5 }, (_, k) => kitchen.cabinets.map((c) => ({ ...c, id: `${k}-${c.id}`, name: `${c.name}-${k}`, offset: c.offset + k * kitchen.room.width }))).flat() };

const time = (fn: () => unknown, runs = 5) => {
  const t: number[] = [];
  for (let i = 0; i < runs; i++) { const a = performance.now(); fn(); t.push(performance.now() - a); }
  return t.sort((a, b) => a - b)[Math.floor(runs / 2)];
};
const rows: string[][] = [];
for (const [name, p] of [['Sample kitchen', kitchen], ['Three rooms', threeRooms], ['Stress (5x cabinets)', stress]] as const) {
  const data = p.cutlist ?? defaultCutlist(p);
  rows.push([name, String(p.cabinets.length + (p.rooms ?? []).reduce((t, r) => t + (r.cabinets?.length ?? 0), 0)),
    (JSON.stringify(p).length / 1024).toFixed(0),
    time(() => normalize(JSON.parse(JSON.stringify(p)))).toFixed(1),
    time(() => priceQuote(p)).toFixed(1),
    time(() => designChecks({ ...p })).toFixed(1), // a fresh design each time: no cached answer
    // The way the app asks: the same design checked by five panels after one change
    time(() => { const q = { ...p }; for (let i = 0; i < 5; i++) designChecks(q); }).toFixed(1),
    time(() => designFingerprint(p)).toFixed(1),
    time(() => optimize(optimizerParts(p, data), cutStock(p, data), data.options), 3).toFixed(1),
    time(() => shopSet(p, drawingsOf(p)), 3).toFixed(1),
    time(() => jobCustomerSet(p), 3).toFixed(1)]);
}
const head = ['Project', 'Cabinets', 'File KB', 'Open', 'Quote', 'Checks', 'Checks ×5 panels', 'Fingerprint', 'Sheet layout', 'Shop drawings', 'Customer drawings'];
console.log(head.join('\t'));
for (const r of rows) console.log(r.join('\t'));
console.log(`heap used ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB`);
