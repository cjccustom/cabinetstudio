// 6.6c-A: the cabinet shop drawing's front elevation sheet. Two fictional fixtures, an inset face-frame
// base and a frameless full-overlay base; front sizes and edges are worked out independently from the
// case geometry and the shop's reveal and gap rules, then read back from the drawn SVG.
//   npm run check:shop-drawing
import { cabinetFromPreset, presets, sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { drawingsOf, shopSet } from '../src/drawings/sheets';
import { drawingQA } from '../src/drawings/qa';
import { drawnDimIds, dimText } from '../src/drawings/draw';
import { frontElevation, partsOf } from '../src/drawings/views';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const near = (a: number, b: number) => Math.abs(a - b) < 1 / 128;

/** One fictional base cabinet, drawer over two doors, 30" wide, alone on the back wall. */
export function fixture(kind: 'inset' | 'frameless', paper: 'tabloid' | 'letter' = 'tabloid'): Project {
  const p = normalize(sampleProject());
  const c = { ...cabinetFromPreset(presets.find((x) => x.id === 'base-1dr2')!, 'back', 40, []), name: kind === 'inset' ? 'B1' : 'B2' };
  const settings = { ...p.settings, ...(kind === 'inset' ? { doorMount: 'inset' as const, construction: 'faceframe' as const } : { doorMount: 'overlay' as const, construction: 'frameless' as const }) };
  return { ...p, name: 'Fictional shop-drawing fixture', settings, cabinets: [c], islands: [], drawings: { ...drawingsOf(p), paper, noLogo: true, titleCompany: ['Example Cabinet Shop', 'Fictional fixture, not a real business', '', ''] } } as Project;
}

if (process.argv[1]?.includes("check-shop-drawing") && process.argv[2] === "probe") {
  for (const k of ['inset', 'frameless'] as const) {
    const p = fixture(k); const c = p.cabinets[0];
    console.log(k, c.width, c.height, c.depth);
    for (const x of partsOf(p, c)) if (x.boxes.length && ['door', 'drawerFront', 'stile', 'rail', 'side', 'top', 'bottom', 'toekick'].includes(x.role ?? '')) console.log(' ', x.role, x.name, x.boxes.map((b) => b.min.map((n) => +n.toFixed(4)).join(',') + ' / ' + b.size.map((n) => +n.toFixed(4)).join(',')).join(' ; '));
    const fe = frontElevation(p, c, { x: 0, y: 0, w: 10, h: 8 });
    console.log(fe.notes, fe.extent);
  }
}

else if (process.argv[1]?.includes("check-shop-drawing")) {
  const texts = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'"));
  const fr = 1 / 16;
  const sheetOf = (p: Project) => shopSet(p, drawingsOf(p)).find((x) => / front elevation$/.test(x.title))!;
  for (const kind of ['inset', 'frameless'] as const) {
    const p = fixture(kind); const c = p.cabinets[0]; const s = p.settings;
    const fe = frontElevation(p, c, { x: 0, y: 0, w: 10, h: 8 });
    const dr = fe.fronts.filter((f) => f.role === 'drawerFront'), doors = fe.fronts.filter((f) => f.role === 'door').sort((a, b) => a.x0 - b.x0);
    eq(`${kind}: one drawer front and a pair of doors, each one front (not its stiles, rails and panel)`, `${dr.length}|${doors.length}`, '1|2');
    // Expected sizes, worked out from the case and the shop's rules (not read from the front code)
    let want: { dr: [number, number, number, number]; door: [number, number]; gapPair: number };
    if (kind === 'inset') {
      const parts = partsOf(p, c);
      const st = parts.filter((x) => x.role === 'stile').flatMap((x) => x.boxes).sort((a, b) => a.min[0] - b.min[0]);
      const rails = parts.filter((x) => x.role === 'rail').flatMap((x) => x.boxes).sort((a, b) => a.min[1] - b.min[1]);
      const ox0 = st[0].min[0] + st[0].size[0], ox1 = st[1].min[0];
      const [bot, mid, top] = rails;
      const r = s.insetReveal;
      // Inset: the opening less the reveal all round; a pair down to a whole 1/16 from (opening − 3 reveals) / 2
      const dw = Math.floor(((ox1 - ox0 - 3 * r) / 2) * 16 + 1e-6) / 16;
      want = { dr: [ox0 + r, mid.min[1] + mid.size[1] + r, ox1 - ox0 - 2 * r, top.min[1] - mid.min[1] - mid.size[1] - 2 * r], door: [dw, mid.min[1] - bot.min[1] - bot.size[1] - 2 * r], gapPair: (ox1 - ox0 - 2 * dw) / 3 };
      eq('inset: the opening is 27" wide between 1 1/2" stiles, drawer opening 6", door opening 20"', `${ox1 - ox0}|${top.min[1] - mid.min[1] - mid.size[1]}|${mid.min[1] - bot.min[1] - bot.size[1]}`, '27|6|20');
      eq('inset: expected fronts are drawer 26 13/16 × 5 13/16, doors 13 5/16 × 19 13/16, pair gaps 1/8', `${dimText(want.dr[2])} × ${dimText(want.dr[3])}|${dimText(want.door[0])} × ${dimText(want.door[1])}|${dimText(want.gapPair)}`, '26 13/16" × 5 13/16"|13 5/16" × 19 13/16"|1/8"');
    } else {
      // Frameless full overlay: the fronts cover the case, half the gap at its outside edges, the full gap between
      const g = s.doorGap, zoneTop = c.height - g / 2, zoneBot = s.toeKickHeight + g / 2;
      const dw = (c.width - g - g) / 2;
      want = { dr: [g / 2, NaN, c.width - g, NaN], door: [dw, NaN], gapPair: g };
      eq('frameless: drawer and door heights fill the case above the kick, less the gaps', near(dr[0].h + doors[0].h + g, zoneTop - zoneBot) && near(doors[0].y0, zoneBot) && near(dr[0].y0 + dr[0].h, zoneTop), true);
      eq('frameless: the drawer front sits a gap above the doors', near(dr[0].y0 - doors[0].y0 - doors[0].h, g), true);
      eq('frameless: expected widths are drawer 29 7/8, doors 14 7/8', `${dimText(want.dr[2])}|${dimText(want.door[0])}`, '29 7/8"|14 7/8"');
    }
    eq(`${kind}: drawer front where expected`, near(dr[0].x0, want.dr[0]) && near(dr[0].w, want.dr[2]) && (isNaN(want.dr[1]) || near(dr[0].y0, want.dr[1])) && (isNaN(want.dr[3]) || near(dr[0].h, want.dr[3])), true);
    eq(`${kind}: doors as expected, the gap between them too`, doors.every((d) => near(d.w, want.door[0]) && (isNaN(want.door[1]) || near(d.h, want.door[1]))) && near(doors[1].x0 - doors[0].x0 - doors[0].w, want.gapPair), true);
    eq(`${kind}: the overall size is the cabinet’s, 30 × 34 1/2 (toe kick returns don’t widen it)`, `${fe.extent.x1 - fe.extent.x0}|${fe.extent.y1 - fe.extent.y0}`, '30|34.5');
    // The printed sheet: the sizes as drawn, ID, revision, units, scale
    const sh = sheetOf(p); const t = texts(sh.svg);
    eq(`${kind}: each front's size is printed on it`, [...dr, ...doors].every((f) => t.includes(`${dimText(f.w)} × ${dimText(f.h)}`)), true);
    eq(`${kind}: the overall 30" and 34 1/2" are dimensioned`, t.includes('30"') && t.includes('34 1/2"'), true);
    const body = sh.svg.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"');
    eq(`${kind}: cabinet ID, revision, units and scale on the sheet`, `${/Cabinet B[12]/.test(body)}|${/Original issue/.test(body)}|${/All dimensions in inches/.test(body)}|${/Scale: \d/.test(body)}`, 'true|true|true|true');
    eq(`${kind}: one view, one scale: the scale bar matches the title block`, `${sh.views?.length}|${/class="scalebar"/.test(sh.svg)}`, '1|true');
    eq(`${kind}: how the fronts sit`, fe.notes[0].startsWith(kind === 'inset' ? 'Inset fronts' : 'Frameless, full overlay'), true);
    eq(`${kind}: unknowns are named, not drawn (cup setback, pulls)`, fe.notes.some((n) => /setback.*isn’t drawn/.test(n)) && fe.notes.some((n) => /Pulls and knobs: not located/.test(n)), true);
    // Hinges: on each door's outside edge, two to a door this height
    const ticks = (fe.svg.match(/class="cut"/g) ?? []).length;
    eq(`${kind}: hinge centers marked, two per door`, ticks, 4);
    for (const paper of ['tabloid', 'letter'] as const) {
      const q = fixture(kind, paper);
      const blocks = drawingQA(shopSet(q, drawingsOf(q)), paper, undefined, drawnDimIds()).filter((f) => f.level === 'block');
      eq(`${kind} ${paper}: the shop set prints (nothing past the border, scales true)`, blocks.map((f) => `${f.sheet} ${f.message}`).join(' | '), '');
    }
  }
  // Revision shows when the set has been issued again
  const r = fixture('inset'); const rs = { ...r, drawings: { ...drawingsOf(r), rev: 2 } } as Project;
  eq('a revised set says Revision 2 on the front elevation', /Revision 2/.test(sheetOf(rs).svg), true);
  // Not every piece has fronts: an open shelf unit says so rather than drawing nothing
  const o = fixture('frameless'); const oc = { ...o.cabinets[0], rows: o.cabinets[0].rows.map((x) => ({ ...x, type: 'open' as const })) };
  const ofe = frontElevation({ ...o, cabinets: [oc] }, oc, { x: 0, y: 0, w: 10, h: 8 });
  eq('no fronts: said, not guessed', `${ofe.fronts.length}|${ofe.notes[0]}`, '0|No doors or drawer fronts: the case front is shown.');
  console.log(failed ? `${failed} of ${failed + passed} shop drawing checks FAILED` : `All ${passed} shop drawing checks passed`);
  if (failed) process.exit(1);
}
