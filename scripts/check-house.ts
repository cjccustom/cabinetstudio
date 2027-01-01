// House floor plans (CS-678). Expected values are worked out by hand from the made-up plan below, not
// from the code under test. Fictional data only.   npm run check:house
import { ftIn, houseChecks, wallLength, wallPieces, type HouseLevel } from '../src/model/house';
import { housePlanSheet, housePlanSvg } from '../src/drawings/housePlan';

let fails = 0, n = 0;
const ok = (c: boolean, m: string) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
const near = (a: number, b: number, m: string) => ok(Math.abs(a - b) < 1e-6, `${m}: ${a} vs ${b}`);

// A 20' x 16' box (centerlines), a partition at 10', a 45° corner closet wall, a double door
// being removed and a new single door and cased opening.
const L: HouseLevel = {
  name: 'Test', rooms: [{ id: 'a', name: 'ROOM A', at: [60, 96] }, { id: 'n', name: 'NEW ROOM', at: [180, 96], status: 'new' }],
  walls: [
    { id: 'S', a: [0, 0], b: [240, 0], t: 6, status: 'existing', exterior: true },
    { id: 'E', a: [240, 0], b: [240, 192], t: 6, status: 'existing', exterior: true },
    { id: 'N', a: [240, 192], b: [0, 192], t: 6, status: 'existing', exterior: true },
    { id: 'W', a: [0, 192], b: [0, 0], t: 6, status: 'existing', exterior: true },
    { id: 'P', a: [120, 0], b: [120, 192], t: 4.5, status: 'existing' },
    { id: 'D', a: [0, 48], b: [48, 0], t: 4.5, status: 'new' },
    { id: 'X', a: [120, 96], b: [240, 96], t: 4.5, status: 'remove' },
  ],
  openings: [
    { id: 'dd', wall: 'P', kind: 'double', at: 60, width: 48, status: 'remove', swing: 'left' },
    { id: 'in', wall: 'P', kind: 'door', at: 60, width: 32, status: 'new', hinge: 'a', swing: 'right' },
    { id: 'co', wall: 'P', kind: 'cased', at: 140, width: 36, status: 'new' },
    { id: 'w1', wall: 'S', kind: 'window', at: 40, width: 36, status: 'existing' },
    { id: 'cl', wall: 'D', kind: 'door', at: 18, width: 24, status: 'new', hinge: 'a', swing: 'left' },
  ],
  fixtures: [{ id: 't', kind: 'toilet', at: [150, 3], w: 20, d: 28, status: 'new' }, { id: 'old', kind: 'tub', at: [200, 3], w: 30, d: 60, status: 'remove' }],
  dims: [{ a: [-3, -3], b: [243, -3], off: -24 }, { a: [0, 240], b: [120, 240], off: 0, status: 'new' }, { a: [0, 250], b: [126, 250], off: 0, status: 'remove' }],
};

// Walls
near(wallLength(L.walls[0]), 240, 'south wall length');
near(wallLength(L.walls[5]), Math.hypot(48, 48), '45° closet wall length (48√2)');
// A wall with no openings is one piece running half its thickness past each end
const s = wallPieces(L.walls[0], []);
ok(s.length === 1, 'plain wall is one piece');
near(s[0][0][0], -3, 'south wall starts 3" past its corner');
near(s[0][1][0], 243, 'south wall ends 3" past its corner');
near(s[0][0][1], 3, 'south wall inner face 3" up');
// The partition with the new door and the cased opening: three pieces, cut at 60-92 and 140-176
const p = wallPieces(L.walls[4], L.openings.filter((o) => o.id === 'in' || o.id === 'co'));
ok(p.length === 3, 'partition in three pieces');
near(p[0][1][1], 60, 'first piece stops at the door');
near(p[1][0][1], 92, 'second piece starts past the 32" door');
near(p[1][1][1], 140, 'second piece stops at the cased opening');
near(p[2][0][1], 176, 'third piece starts past the 36" opening');
near(p[2][1][1], 194.25, 'third piece runs 2-1/4" past the north wall centerline');
// Open ends stop square
near(wallPieces({ ...L.walls[0], openA: true, openB: true }, [])[0][0][0], 0, 'open end stops at its point');

// Checks: the removed double door and the new door share the wall without a conflict; a real overlap
// and an opening past the end of its wall are reported
ok(houseChecks(L).length === 0, `made-up plan has no plan errors: ${houseChecks(L).join('; ')}`);
const bad = houseChecks({ ...L, openings: [...L.openings, { id: 'x', wall: 'P', kind: 'door', at: 150, width: 30, status: 'new' }, { id: 'y', wall: 'S', kind: 'window', at: 230, width: 30, status: 'existing' }] });
ok(bad.some((m) => m.startsWith('x: overlaps co')), 'overlapping new openings reported');
ok(bad.some((m) => m.startsWith('y: runs past')), 'opening past the wall end reported');

// Feet and inches
ok(ftIn(148.5) === `12'-4 1/2"`, `ftIn 148.5 = 12'-4 1/2" (${ftIn(148.5)})`);
ok(ftIn(336) === `28'-0"`, 'ftIn 336');
ok(ftIn(158.75) === `13'-2 3/4"`, 'ftIn 158.75');
ok(ftIn(93.125) === `7'-9 1/8"`, 'ftIn 93.125');

// Drawings: what each plan shows
const fr = { x: 0, y: 0, w: 10, h: 8 }, ext = { x0: -30, y0: -40, x1: 260, y1: 260 };
const ex = housePlanSvg(L, 'existing', fr, 0.25, ext), pr = housePlanSvg(L, 'proposed', fr, 0.25, ext);
ok(!ex.includes('NEW ROOM') && pr.includes('NEW ROOM'), 'new room named only on the proposed plan');
ok(ex.includes('ROOM A') && pr.includes('ROOM A'), 'existing room on both');
ok(/stroke-dasharray/.test(ex) && ex.includes('fill="#fff" stroke="#000" stroke-width="0.012" stroke-dasharray'), 'wall to be removed dashed on the existing plan');
ok(!pr.includes('fill="#fff" stroke="#000" stroke-width="0.012" stroke-dasharray'), 'removed wall absent from the proposed plan');
ok(pr.includes('fill="#1a1a1a"') && !ex.includes('fill="#1a1a1a"'), 'new walls solid black on the proposed plan only');
ok(ex.includes(`20'-6"`) && pr.includes(`20'-6"`), 'overall dimension 20\'-6" (to outside faces) on both');
ok(pr.includes(`>10'-0"<`) && !ex.includes(`>10'-0"<`), 'proposed-only dimension on the proposed plan only');
ok(ex.includes(`>10'-6"<`) && !pr.includes(`>10'-6"<`), 'existing-only dimension on the existing plan only');
const count = (h: string, t: string) => h.split(t).length - 1;
ok(count(ex, '<path') === 2, `existing plan: two door arcs for the double door (${count(ex, '<path')})`);
ok(count(pr, '<path') === 2, `proposed plan: arcs for the new door and the closet door (${count(pr, '<path')})`);
// Everything inside the sheet
const sheet = housePlanSheet(L, 'proposed', { project: 'Test house', title: 'First floor', date: '2027-01-01', sheet: 'A-2', status: 'PRELIMINARY', notes: ['Note one.'] }, ext);
const xs = [...sheet.matchAll(/ (?:x|x1|x2)="(-?[\d.]+)"/g)].map((m) => +m[1]), ys = [...sheet.matchAll(/ (?:y|y1|y2)="(-?[\d.]+)"/g)].map((m) => +m[1]);
ok(Math.min(...xs) >= 0.4 && Math.max(...xs) <= 16.6 && Math.min(...ys) >= 0.4 && Math.max(...ys) <= 10.6, 'everything on the sheet inside the border');

console.log(fails ? `${fails} of ${n} house checks FAILED` : `all ${n} house checks pass`);
if (fails) process.exit(1);
