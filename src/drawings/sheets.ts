// Drawing sets: the customer's (cover, floor plan, wall elevations) and the shop's (a wall
// assembly sheet per wall, then a sheet per cabinet), on 11×17 or letter, each with CJC's title
// block. Every sheet is one SVG at true size, so it prints to scale.
import { canSpots } from '../model/lighting';
import { jobRooms } from '../model/rooms';
import { cabinetMoldings, forCustomer, moldLabel, profileByNum, profileLabel, type MoldPiece } from '../model/moldings';
import { resolveEnds } from '../model/layout';
import type { Cabinet, Part, Project, WallId } from '../model/types';
import { wallOrder, wallNames, wallLength } from '../model/layout';
import { clientName, clientOf, COMPANY } from '../model/client';
import { eff } from '../model/parts';
import { doorPhotoPath, doorProfileViews } from './doorProfile';
import { doorDrawings } from '../model/eagleDrawings';
import { profileItems, profileViews } from './profileSheet';
import { assemblyView } from './assembly';
import { wallIso } from './iso';
import { styleById } from '../model/eagle';
import { baseLabel } from '../model/cabinetBase';
import { fmt } from '../units';
import { beamSection, cabinetsOn, crownBuildItems, ceilingPlan, faceFrameView, floorPlan, frontElevation, mantelViews, partRows, partsOf, sidePanelLayout, sideSection, wallElevation } from './views';
import { joineryLabel } from '../model/parts';
import { hardwareOrder } from '../model/hardware';
import { cabLightLabel, electricianHtml, lightingSpecHtml } from '../model/cabinetLighting';
import { pullSpots } from '../model/pulls';
import { hingeTypes } from '../model/eagle';
import { cofferOf, cofferParts } from '../model/coffer';
import { fuelLabel, mantelOf, upperTop } from '../model/mantel';
import { cofferScope, scopeLine } from '../model/quote';
import { blockingThickness, doorHinges, slideLines, slideMount } from '../model/mounting';
import { beginEdits, dimText, drawingCss, endEdits, inView, markRevision, scaleName, takeViews, type DrawingEdits, type Frame, type ViewInfo } from './draw';
import { RESTRICTOR_NOTE, cabinetCallouts, forAudience, jobCallouts, type Audience } from './notes';
import { LOGO, LOGO_ASPECT } from './logo';
import { tableViews } from './tableViews';
import { runScheduleHtml } from './runSchedule';
import { cabinetFamilies, familyOf, runPart, type Family } from '../model/families';
import { furnitureIso } from './furnitureIso';
import { woodColor } from '../model/woodColors';
import { pieceViews, piecesOf, type Piece } from './pieceViews';
import { tableParts } from '../model/tableParts';
import { furnitureOf, tableChecks, tableFinishLabel, tableScope, type DiningTable } from '../model/furniture';
import { detailOk, detailTitle, detailsOf, drawDetail, inSet, suggestedCut, type Detail, wallSection, wideDetail } from './details';

/** The details for a set, numbered, two to a sheet: 1/A5, 2/A5, 3/A6… */
function placeDetails(p: Project, set: 'customer' | 'shop', prefix: string, first: number) {
  const list = detailsOf(p).filter((d) => inSet(d, set) && detailOk(p, d));
  // Two to a sheet; a wide one (a full-height side view) gets a sheet of its own
  const out: { d: Detail; n: number; sheet: string }[] = [];
  let sheetNo = first, n = 0;
  for (const d of list) {
    if (wideDetail(d)) { if (n) { sheetNo++; n = 0; } out.push({ d, n: 1, sheet: `${prefix}${sheetNo}` }); sheetNo++; continue; }
    out.push({ d, n: n + 1, sheet: `${prefix}${sheetNo}` });
    n++;
    if (n === 2) { sheetNo++; n = 0; }
  }
  return out;
}

/** Details sheets: two details side by side, each with its bubble, title, scale and note. */
function detailSheets(p: Project, s: DrawingSettings, placed: { d: Detail; n: number; sheet: string }[]): Sheet[] {
  const A = area(s.paper);
  const out: Sheet[] = [];
  const bySheet = new Map<string, typeof placed>();
  for (const x of placed) bySheet.set(x.sheet, [...(bySheet.get(x.sheet) ?? []), x]);
  for (const pair of bySheet.values()) {
    const w = wideDetail(pair[0].d) ? A.w : A.w / 2;
    const body = pair.map(({ d, n }, j) => {
      const f: Frame = { x: A.x + j * w, y: A.y, w: w - 0.1, h: A.h - 0.95 };
      const dr = inView(`detail:${d.id}`, `Detail: ${detailTitle(p, d)}`, () => drawDetail(p, d, f));
      if (!dr) return '';
      const by = A.y + A.h - 0.8;
      const bx = f.x + 0.4;
      return dr.svg
        + `<circle class="tag" cx="${bx}" cy="${by + 0.2}" r="0.2"/><text x="${bx}" y="${by + 0.26}" font-size="0.17" font-weight="700" text-anchor="middle">${n}</text>`
        + `<line class="thin" x1="${bx + 0.3}" y1="${by + 0.25}" x2="${f.x + f.w - 0.2}" y2="${by + 0.25}"/>`
        + `<text x="${bx + 0.32}" y="${by + 0.2}" font-size="0.14" font-weight="700">${esc(detailTitle(p, d).toUpperCase())}</text>`
        + `<text x="${bx + 0.32}" y="${by + 0.4}" font-size="0.085">Scale: ${esc(scaleName(dr.scale))}</text>`
        + (d.note?.trim() ? html({ x: bx + 0.3, y: by + 0.46, w: f.w - 0.8, h: 0.4 }, `<p>${esc(d.note.trim())}</p>`, 0.085) : '')
        + (j === 1 ? `<line class="thin" x1="${f.x - 0.05}" y1="${A.y}" x2="${f.x - 0.05}" y2="${A.y + A.h}"/>` : '');
    }).join('');
    out.push(sheet(p, s, pair[0].sheet, 'Details', 'As noted', body));
  }
  return out;
}

/** Wall-section markers for an elevation, pointing at where each detail is drawn. */
const cutsOn = (p: Project, placed: { d: Detail; n: number; sheet: string }[], wall: WallId) =>
  placed.filter(({ d }) => d.kind === 'wall' && d.wall === wall).map(({ d, n, sheet }) => ({ at: d.at ?? suggestedCut(p, wall), ref: `${n}/${sheet}` }));

export type Paper = 'tabloid' | 'letter';
export const papers: Record<Paper, { w: number; h: number; label: string }> = {
  tabloid: { w: 17, h: 11, label: '11 × 17' },
  letter: { w: 11, h: 8.5, label: '8-1/2 × 11' },
};

/** A note typed onto a sheet, at a spot in paper inches from its top left. */
export interface SheetText { id: string; x: number; y: number; text: string; size?: number }
export interface DrawingSettings {
  paper: Paper; rev: number; cover?: string; notes: string;
  /** Pictures for the 3D views sheet (saved 3D views and renderings), embedded so the set stands on its own. Filled in when the set goes out. */
  views?: string[];
  /** Changes to the drawings themselves: view scales and dimensions hidden, retyped or moved. */
  edits?: DrawingEdits;
  /** Notes typed onto sheets, by sheet number. */
  texts?: Record<string, SheetText[]>;
  /** Ceiling plan: show the recessed lights (default) and the beam centerline dimensions. */
  rcpLights?: boolean;
  rcpCenters?: boolean;
  /** Shop drawings: one set per cabinet family, with a sheet for each other size (default), or a full set for every group of identical cabinets. */
  shopLayout?: 'family' | 'cabinet';
  /** Customer elevations: what's built on the side walls and ceiling, cut in section (shaded) or seen from the side. */
  sides?: Partial<Record<WallId, 'section' | 'side'>>;
  /** Pictures saved from the 3D design view for the customer set's 3D views sheet, each with a caption. */
  shots?: { url: string; label: string }[];
  /** The door style photo, embedded when the set goes out (else its path next to the page). */
  doorPhoto?: string;
  /** Each revision: date, what changed, and the cabinets to mark. */
  revisions?: import('../model/revisions').Revision[];
  /** The design as the set last went out (by cabinet tag), to tell what the next revision changed. */
  revBase?: Record<string, string>;
  /** From a drawing template (templates.ts): customer sheets left out, the title block's company lines and logo, standard and installation notes, the furniture disclaimer, and which template. */
  omit?: import('./templates').OptionalSheet[];
  titleCompany?: string[];
  noLogo?: boolean;
  stdNotes?: string;
  installNotes?: string;
  disclaimer?: string;
  template?: { id: string; name: string; at: number };
}
export const drawingsOf = (p: Project): DrawingSettings => ({ paper: 'tabloid', rev: 0, notes: '', ...p.drawings });

export interface Sheet { id: string; number: string; title: string; svg: string; /** The views on it, with their scales, for the viewer. */ views?: ViewInfo[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const M = 0.4;
const tbH = (paper: Paper) => (paper === 'tabloid' ? 0.85 : 0.72);
const today = () => new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });

/** The drawing area on a sheet, inside the border and above the title block. */
export function area(paper: Paper): Frame {
  const P = papers[paper];
  return { x: M + 0.15, y: M + 0.15, w: P.w - 2 * M - 0.3, h: P.h - 2 * M - tbH(paper) - 0.3 };
}

/** While a job with several rooms is drawn: each room's sheet numbers carry its room number, and the one cover lists the whole job. */
let jobSet: { prefix: string; title?: string; index?: string[][] } | null = null;
const shownNumber = (n: string) => (jobSet && n !== 'A0' ? `${jobSet.prefix}${n}` : n);

function titleBlock(p: Project, s: DrawingSettings, number: string, title: string, scale: string): string {
  const P = papers[s.paper];
  const h = tbH(s.paper);
  const y = P.h - M - h;
  const x0 = M, x1 = P.w - M;
  const c = clientOf(p);
  const fs = s.paper === 'tabloid' ? 1 : 0.85;
  const cols = s.paper === 'tabloid' ? [3.4, 5.2, 3.2, 2.4] : [2.6, 3.0, 2.0, 1.4];
  const xs = [x0];
  for (const w of cols) xs.push(xs[xs.length - 1] + w);
  const t = (x: number, yy: number, str: string, size: number, weight = 400) => `<text x="${x}" y="${yy}" font-size="${size * fs}" font-weight="${weight}">${esc(str)}</text>`;
  // A long sheet title or client name shrinks to fit its column rather than running into the next one
  const fit = (str: string, size: number, col: number) => Math.min(size, (cols[col] - 0.24) / (fs * 0.58 * Math.max(1, str.length)));
  return [
    `<rect class="f" x="${x0}" y="${y}" width="${x1 - x0}" height="${h}"/>`,
    ...xs.slice(1, -1).map((x) => `<line class="thin" x1="${x}" y1="${y}" x2="${x}" y2="${y + h}"/>`),
    `<line class="thin" x1="${xs[4]}" y1="${y}" x2="${xs[4]}" y2="${y + h}"/>`,
    // Logo, then address, phone and licenses
    ...(s.noLogo ? [t(xs[0] + 0.12, y + h * 0.36, (s.titleCompany ?? COMPANY)[0] ?? COMPANY[0], 0.12, 700)] : [`<image href="${LOGO}" x="${xs[0] + 0.12}" y="${y + 0.07}" width="${(h * 0.4) * LOGO_ASPECT}" height="${h * 0.4}"/>`]),
    t(xs[0] + 0.12, y + h * 0.6, (s.titleCompany ?? COMPANY.slice(1))[s.titleCompany ? 1 : 0] ?? '', 0.075),
    t(xs[0] + 0.12, y + h * 0.73, (s.titleCompany ?? COMPANY.slice(1))[s.titleCompany ? 2 : 1] ?? '', 0.075),
    t(xs[0] + 0.12, y + h * 0.86, (s.titleCompany ?? COMPANY.slice(1))[s.titleCompany ? 3 : 2] ?? '', 0.065),
    t(xs[1] + 0.12, y + 0.2, 'CLIENT / PROJECT', 0.065, 600),
    t(xs[1] + 0.12, y + 0.38, clientName(c) || p.name, fit(clientName(c) || p.name, 0.13, 1), 700),
    t(xs[1] + 0.12, y + 0.54, c.address || c.location || '', 0.09),
    t(xs[1] + 0.12, y + 0.68, number === 'A0' && jobSet?.title ? jobSet.title : p.name, 0.085),
    t(xs[2] + 0.12, y + 0.2, 'SHEET', 0.065, 600),
    t(xs[2] + 0.12, y + 0.42, title, fit(title, 0.12, 2), 700),
    t(xs[2] + 0.12, y + 0.62, `Scale: ${scale}`, 0.085),
    t(xs[3] + 0.12, y + 0.2, 'DATE', 0.065, 600),
    t(xs[3] + 0.12, y + 0.36, today(), 0.09),
    t(xs[3] + 0.12, y + 0.54, 'REVISION', 0.065, 600),
    t(xs[3] + 0.12, y + 0.68, s.rev ? `Rev ${s.rev}` : 'Original', 0.09),
    `<text x="${(xs[4] + x1) / 2}" y="${y + h / 2 + 0.12}" font-size="${0.34 * fs}" font-weight="700" text-anchor="middle">${esc(shownNumber(number))}</text>`,
  ].join('');
}

/**
 * A scale bar for checking a print: so many feet at the sheet's scale, ticked each foot, with the scale
 * and "print at 100%". Drawn only when every view on the sheet is at one scale. Between the drawing
 * area and the title block, where nothing else goes.
 */
export function scaleBar(paper: Paper, perFoot: number): string {
  const P = papers[paper];
  const feet = Math.max(1, Math.min(16, Math.ceil(1 / perFoot)));
  const L = feet * perFoot;
  const x0 = M + 0.2, y = P.h - M - tbH(paper) - 0.06;
  const ticks = Array.from({ length: feet + 1 }, (_, i) => i).filter((i) => feet <= 8 || i % Math.ceil(feet / 8) === 0 || i === feet);
  return `<g class="scalebar" data-perfoot="${perFoot}" data-feet="${feet}">`
    + `<line class="sb" x1="${x0}" y1="${y}" x2="${+(x0 + L).toFixed(4)}" y2="${y}"/>`
    + ticks.map((i) => `<line class="sb" x1="${+(x0 + i * perFoot).toFixed(4)}" y1="${y - 0.03}" x2="${+(x0 + i * perFoot).toFixed(4)}" y2="${y + 0.03}"/>`).join('')
    + `<text x="${+(x0 + L + 0.08).toFixed(4)}" y="${y + 0.02}" font-size="0.06">${feet}'-0" at ${esc(scaleName(perFoot))}: print at 100% (actual size) and this bar measures ${fmt(L)}</text></g>`;
}

function sheet(p: Project, s: DrawingSettings, number: string, title: string, scale: string, body: string): Sheet {
  const P = papers[s.paper];
  const views = takeViews();
  const one = views.length && views.every((v) => v.scale === views[0].scale) ? views[0].scale : null;
  // Views at different scales, each labeled with its own: the title block says so instead of naming one
  if (views.length > 1 && !one && !/;|as noted/i.test(scale)) scale = 'As noted';
  const svg = `<svg class="dwg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${P.w} ${P.h}" width="${P.w}in" height="${P.h}in">`
    + `<rect x="0" y="0" width="${P.w}" height="${P.h}" fill="#fff"/>`
    + `<rect class="heavy" x="${M}" y="${M}" width="${P.w - 2 * M}" height="${P.h - 2 * M}"/>`
    + body + sheetTexts(s, number) + (one ? scaleBar(s.paper, one) : '') + titleBlock(p, s, number, title, scale) + '</svg>';
  return { id: number, number, title, svg, views };
}

/** Notes typed onto the sheet, with a target over each for moving or changing it in the viewer. */
function sheetTexts(s: DrawingSettings, number: string): string {
  return (s.texts?.[number] ?? []).map((t) => {
    const size = t.size ?? 0.11;
    const lines = t.text.split('\n');
    const w = Math.max(...lines.map((l) => l.length)) * size * 0.55, h = lines.length * size * 1.25;
    return `<text class="sheet-note" x="${t.x}" y="${t.y + size}" font-size="${size}">${lines.map((l, i) => `<tspan x="${t.x}" dy="${i ? size * 1.25 : 0}">${esc(l)}</tspan>`).join('')}</text>`
      + `<rect class="hit" x="${t.x - 0.04}" y="${t.y - 0.03}" width="${w + 0.08}" height="${h + 0.08}" data-note="${esc(t.id)}" data-sheet="${esc(number)}"/>`;
  }).join('');
}

/** HTML (tables, lists) placed on a sheet. */
// Laid out at 100 units to the inch: browsers round CSS sizes to whole pixels, and a pixel is a full inch at sheet scale.
const html = (f: Frame, inner: string, size = 0.1) =>
  `<g transform="translate(${f.x} ${f.y}) scale(0.01)"><foreignObject x="0" y="0" width="${f.w * 100}" height="${f.h * 100}"><div xmlns="http://www.w3.org/1999/xhtml" class="fo" style="font-size:${size * 100}px">${inner}</div></foreignObject></g>`;

/** The notes column on an elevation: the job's, then each cabinet's on that wall, by tag. */
function wallNotes(p: Project, wall: WallId, a: Audience): string {
  // A note shared by several cabinets is listed once, with all their names
  const by = new Map<string, string[]>();
  for (const c of cabinetsOn(p, wall)) for (const n of forAudience(cabinetCallouts(p, c), a)) by.set(n.text, [...(by.get(n.text) ?? []), c.name]);
  const items = [...by.entries()].map(([t, names]) => `<li><b>${esc(names.join(', '))}</b> ${esc(t)}</li>`);
  // A wall with nothing built on it (drawn for the side walls in section) gets no door or hardware notes
  if (!cabinetsOn(p, wall).length) return p.drawings?.sides?.[wall] === 'section' ? '<h2>Notes</h2><p>Built-ins on the side walls and the coffered ceiling are shown cut through and shaded, to show how far each comes out into the room.</p>' : '';
  const all = [...jobCallouts(p, a).map((t) => `<li>${esc(t)}</li>`), ...items];
  return all.length ? `<h2>Notes</h2><ul>${all.join('')}</ul>` : '';
}

const wallsWithWork = (p: Project) => wallOrder.filter((w) => cabinetsOn(p, w).length > 0);

/* ---------- Customer set ---------- */

/**
 * The client's drawings for the whole job: one room's set, or for a job with several rooms each
 * room's sheets in turn (numbered by room, titled with its name) after a single cover.
 */
export function jobCustomerSet(p: Project): Sheet[] {
  const rooms = jobRooms(p);
  if (rooms.length < 2) return customerSet(p, drawingsOf(p));
  const draw = (index?: string[][]) => rooms.flatMap((r, i) => {
    const one = { ...r.project, name: `${p.name} · ${r.name}` };
    jobSet = { prefix: `${i + 1}-`, title: p.name, index };
    try {
      return customerSet(one, { ...drawingsOf(one), doorPhoto: drawingsOf(p).doorPhoto })
        .filter((x) => i === 0 || x.number !== 'A0')
        .map((x) => ({ ...x, number: x.number === 'A0' ? 'A0' : `${i + 1}-${x.number}`, title: x.number === 'A0' ? x.title : `${r.name}: ${x.title}` }));
    } finally { jobSet = null; }
  });
  // Drawn once to learn every room's sheets, then again so the cover lists them all
  return draw(draw().map((x) => [x.number, x.title]));
}

/** The revision list: each revision's number in its triangle, date and what changed (newest first). */
function revTableHtml(s: DrawingSettings): string {
  const revs = [...(s.revisions ?? [])].sort((a, b) => b.rev - a.rev).slice(0, 6);
  if (!revs.length) return '';
  return `<h2>Revisions</h2><table class="revs">${revs.map((r) => `<tr><td class="rv">${r.rev}</td><td>${esc(r.date)}</td><td>${esc(r.note).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>`
    + `<p class="small">Changed cabinets carry the revision number in a triangle beside their tags.</p>`;
}

/** Mark the cabinets the current revision changed. */
function beginMarks(s: DrawingSettings) {
  const last = s.revisions?.find((r) => r.rev === s.rev);
  markRevision(s.rev, last?.tags ?? []);
}

export function customerSet(p: Project, s: DrawingSettings): Sheet[] {
  beginEdits(s.edits);
  beginMarks(s);
  // The customer's set names no suppliers (the shop set keeps them)
  try { return customerSheets(p, s).map((x) => ({ ...x, title: forCustomer(x.title), svg: forCustomer(x.svg) })); } finally { endEdits(); }
}
function customerSheets(p: Project, s: DrawingSettings): Sheet[] {
  const A = area(s.paper);
  // A wall with nothing on it still gets an elevation when it's asked to show the side walls in section
  const walls = wallOrder.filter((w) => cabinetsOn(p, w).length > 0 || !!s.sides?.[w]);
  const sheets: Sheet[] = [];
  const om = (k: import('./templates').OptionalSheet) => (s.omit ?? []).includes(k);
  const ceiling = cofferOf(p).on && !om('ceiling');
  const first = ceiling ? 3 : 2;
  const placed = placeDetails(p, 'customer', 'A', first + walls.length);
  const detailIdx = [...new Set(placed.map((x) => x.sheet))].map((n) => [n, 'Details']);
  // The door style sheet goes last, after any details
  const doorStyle = !om('door') && styleById(eff({ overrides: undefined } as never, p.settings).doorStyleId).profile !== 'slab' && p.cabinets.some((c) => c.rows.some((r) => r.type === 'doors' || r.type === 'drawer'));
  // After the details: the 3D views (a wall or two to a sheet, then any saved pictures), the schedule
  // and selections, the door style, the moulding and beadboard profiles, each table, then the lighting spec
  let nextNo = first + walls.length + detailIdx.length;
  // 3D views saved from the design view ("Add to drawings"), then saved renderings: four to a sheet
  const pics = om('pictures') ? [] : [...(s.shots ?? []).map((x) => ({ url: x.url, label: x.label })), ...(s.views ?? []).filter((u) => u.startsWith('data:')).slice(0, 4).map((url) => ({ url, label: 'Rendering' }))];
  // Each wall's work drawn in 3D, two walls to a sheet
  const isoWalls = om('iso') ? [] : walls.filter((w) => cabinetsOn(p, w).length > 0);
  const isoNos = Array.from({ length: Math.ceil(isoWalls.length / 2) }, () => `A${nextNo++}`);
  const picNos = Array.from({ length: Math.ceil(pics.length / 4) }, () => `A${nextNo++}`);
  const schedNo = `A${nextNo++}`;
  const doorNo = `A${doorStyle ? nextNo++ : nextNo}`;
  const profiles = om('profiles') ? [] : profileItems(p);
  const profNo = `A${profiles.length ? nextNo++ : nextNo}`;
  const tableNos = furnitureOf(p).map(() => `A${nextNo++}`);
  const pieces = piecesOf(p);
  const pieceNos = pieces.map(() => `A${nextNo++}`);
  const spec = om('lighting') ? '' : lightingSpecHtml(p);
  const specNo = `A${nextNo}`;
  const index = [['A0', 'Cover'], ['A1', 'Floor plan'], ...(ceiling ? [['A2', 'Ceiling plan']] : []), ...walls.map((w, i) => [`A${i + first}`, `${wallNames[w]} elevation`]), ...detailIdx, ...isoNos.map((n) => [n, '3D drawings']), ...picNos.map((n) => [n, '3D views']), [schedNo, 'Schedule & selections'], ...(doorStyle ? [[doorNo, 'Door style']] : []), ...(profiles.length ? [[profNo, 'Moulding & beadboard profiles']] : []), ...furnitureOf(p).map((t, i) => [tableNos[i], t.name]), ...pieces.map((pc, i) => [pieceNos[i], pc.name]), ...(spec ? [[specNo, 'Cabinet lighting']] : [])];
  // Cover: the picture, the job, and what's in the set
  const c = clientOf(p);
  const imgW = A.w * 0.64;
  const cover = [
    s.cover ? `<image href="${esc(s.cover)}" x="${A.x}" y="${A.y}" width="${imgW}" height="${A.h}" preserveAspectRatio="xMidYMid meet"/>` : `<rect class="ghost" x="${A.x}" y="${A.y}" width="${imgW}" height="${A.h}"/><text x="${A.x + imgW / 2}" y="${A.y + A.h / 2}" font-size="0.14" text-anchor="middle" fill="#888">Add a 3D view or rendering for the cover</text>`,
    html({ x: A.x + imgW + 0.3, y: A.y, w: A.w - imgW - 0.3, h: A.h }, `
      <img src="${LOGO}" alt="CJC Custom Carpentry" style="width:62%;margin:0 0 1.2em"/>
      <h1>${esc(jobSet?.title ?? p.name)}</h1>
      <p class="big">${esc(clientName(c))}</p>
      <p>${esc(c.address || c.location || '')}</p>
      <h2>Drawings</h2>
      <table class="idx">${(jobSet?.index ?? index).map(([n, t]) => `<tr><td>${n}</td><td>${esc(t)}</td></tr>`).join('')}</table>
      ${s.stdNotes || s.notes ? `<h2>Notes</h2>${[s.stdNotes, s.notes].filter(Boolean).map((n) => `<p>${esc(n!).replace(/\n/g, '<br>')}</p>`).join('')}` : ''}
      <p class="small">Drawings show design intent. Final dimensions are field verified before fabrication.</p>
      ${revTableHtml(s)}
      <div class="approve"><h2>Approval</h2><p>I have reviewed these drawings and the selections on ${esc(schedNo)}, and approve them ☐ as drawn ☐ with the changes marked.</p>
      <p>Signature ______________________________</p><p>Date ______________</p></div>`, s.paper === 'tabloid' ? 0.13 : 0.11),
  ].join('');
  sheets.push(sheet(p, s, 'A0', 'Cover', 'None', cover));
  // The plan keys each drawn wall to its elevation sheet
  const marks = Object.fromEntries(walls.map((w, i) => [w, `A${i + first}`])) as Partial<Record<WallId, string>>;
  const plan = inView('plan', 'Floor plan', () => floorPlan(p, A, marks));
  sheets.push(sheet(p, s, 'A1', 'Floor plan', scaleName(plan.scale), plan.svg));
  if (ceiling) {
    const rcp = inView('rcp', 'Ceiling plan', () => ceilingPlan(p, { ...A, w: A.w * 0.74 }, { lights: s.rcpLights ?? true, centers: !!s.rcpCenters }));
    const notes = html({ x: A.x + A.w * 0.76, y: A.y, w: A.w * 0.24, h: A.h }, `<h2>Notes</h2><p>${esc(cofferScope(p) ?? '')}</p><p class="small">Coffer sizes are clear openings, fascia face to fascia face.</p>`, s.paper === 'tabloid' ? 0.11 : 0.09);
    sheets.push(sheet(p, s, 'A2', 'Ceiling plan', scaleName(rcp.scale), rcp.svg + notes));
  }
  walls.forEach((w, i) => {
    const e = inView(`elev:${w}`, `${wallNames[w]} elevation`, () => wallElevation(p, w, { ...A, w: A.w * 0.74 }, 'customer', cutsOn(p, placed, w), s.sides?.[w]));
    const notes = html({ x: A.x + A.w * 0.76, y: A.y, w: A.w * 0.24, h: A.h }, wallNotes(p, w, 'customer'), s.paper === 'tabloid' ? 0.11 : 0.09);
    sheets.push(sheet(p, s, `A${i + first}`, `${wallNames[w]} elevation`, scaleName(e.scale), e.svg + notes));
  });
  sheets.push(...detailSheets(p, s, placed));
  const fsN = s.paper === 'tabloid' ? 0.11 : 0.09;
  isoNos.forEach((no, i) => {
    const ws = isoWalls.slice(i * 2, i * 2 + 2);
    const half = A.w / ws.length;
    const body = ws.map((w, j) => {
      const fr = { x: A.x + j * half + 0.15, y: A.y + 0.1, w: half - 0.3, h: A.h - 0.6 };
      const eNo = `A${walls.indexOf(w) + first}`;
      return wallIso(p, w, fr, wallLength(p.room, w), p.room.height)
        + `<text x="${fr.x + fr.w / 2}" y="${A.y + A.h - 0.28}" font-size="0.12" font-weight="700" text-anchor="middle">${esc(wallNames[w].toUpperCase())}</text>`
        + `<text x="${fr.x + fr.w / 2}" y="${A.y + A.h - 0.12}" font-size="0.085" text-anchor="middle">sizes on ${eNo}</text>`;
    }).join('');
    sheets.push(sheet(p, s, no, '3D drawings', 'No scale', body));
  });
  // 3D views: pictures from the 3D model and saved renderings, two by two, each captioned
  picNos.forEach((no, i) => {
    const page = pics.slice(i * 4, i * 4 + 4);
    const cols = page.length > 1 ? 2 : 1, rows = Math.ceil(page.length / cols);
    const gap = 0.25, capH = 0.3;
    const cw = (A.w - gap * (cols - 1)) / cols, ch = (A.h - gap * (rows - 1)) / rows;
    const body = page.map((x, j) => {
      const fx = A.x + (j % cols) * (cw + gap), fy = A.y + Math.floor(j / cols) * (ch + gap);
      return `<rect x="${fx}" y="${fy}" width="${cw}" height="${ch - capH}" fill="#fff" stroke="#bbb" stroke-width="0.008"/>`
        + `<image href="${esc(x.url)}" x="${fx + 0.06}" y="${fy + 0.06}" width="${cw - 0.12}" height="${ch - capH - 0.12}" preserveAspectRatio="xMidYMid meet"/>`
        + `<text x="${fx + cw / 2}" y="${fy + ch - 0.1}" font-size="0.11" font-weight="700" text-anchor="middle">${esc((x.label || '3D view').toUpperCase())}</text>`;
    }).join('');
    sheets.push(sheet(p, s, no, '3D views', 'No scale', body));
  });
  sheets.push(sheet(p, s, schedNo, 'Schedule & selections', 'No scale', scheduleSheet(p, A, fsN)));
  if (doorStyle) {
    // Three even columns: the door as a photo, a typical door drawn and dimensioned, what it is; the
    // framing bead full size in section across the bottom. One set of line weights throughout.
    const gap = 0.3, colW = (A.w - 2 * gap) / 3, topH = A.h * 0.6;
    const col = (i: number) => A.x + i * (colW + gap);
    const photo = s.doorPhoto ?? doorPhotoPath(p);
    const front: Frame = { x: col(1), y: A.y, w: colW, h: topH };
    // The door maker's own profile drawings across the bottom (they're the accurate ones), all at the
    // scale that prints their lines at one weight; our drawn section only when there's no bead drawing
    const ddr = doorDrawings(p.settings).filter((d) => d.what !== 'Outside edge');
    const rowY = A.y + topH + 0.35, rowH = A.h - topH - 0.75;
    const sec: Frame | null = ddr.some((d) => d.what === 'Framing bead') ? null : { x: A.x, y: rowY, w: A.w, h: rowH };
    const dv = inView('door-profile', 'Door style', () => doorProfileViews(p, sec, front));
    if (dv) {
      const fsD = s.paper === 'tabloid' ? 0.11 : 0.09;
      const caption = (x: number, w: number, y: number, t: string) => `<text x="${x + w / 2}" y="${y}" font-size="0.11" font-weight="700" text-anchor="middle">${esc(t)}</text>`;
      const pic = photo
        ? `<rect x="${col(0)}" y="${A.y}" width="${colW}" height="${topH - 0.3}" fill="#fff" stroke="#bbb" stroke-width="0.008"/>`
          + `<image href="${esc(photo)}" x="${col(0) + 0.15}" y="${A.y + 0.15}" width="${colW - 0.3}" height="${topH - 0.6}" preserveAspectRatio="xMidYMid meet"/>`
          + caption(col(0), colW, A.y + topH - 0.1, 'THE DOOR STYLE')
        : '';
      const sample = html({ x: col(0), y: A.y + topH, w: colW, h: 0.3 }, `<p class="small" style="text-align:center">Sample shown unfinished; yours is ${p.settings.finish === 'stain' ? 'stained or clear finished as selected' : 'painted'}.</p>`, fsD * 0.8);
      const notes = html({ x: col(2), y: A.y, w: colW, h: topH }, `<h2>Door style</h2><ul>${dv.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`, fsD);
      let drawings = '';
      if (ddr.length) {
        // One printed line weight for all of them: the section line weight, or less if that won't fit
        const slotW = A.w / ddr.length - 0.4, slotH = rowH - 0.35;
        const T = Math.min(0.012, ...ddr.map((d) => Math.min(slotW / (d.w / d.stroke), slotH / (d.h / d.stroke))));
        drawings = '<defs><filter id="ink"><feComponentTransfer><feFuncR type="table" tableValues="0 0 0.25 1 1"/><feFuncG type="table" tableValues="0 0 0.25 1 1"/><feFuncB type="table" tableValues="0 0 0.25 1 1"/></feComponentTransfer></filter></defs>'
          + ddr.map((d, i, all) => {
            const tallest = Math.max(...all.map((x) => (x.h * T) / x.stroke));
            const w = (d.w * T) / d.stroke, h = (d.h * T) / d.stroke;
            const cx = A.x + (A.w / ddr.length) * (i + 0.5);
            const y = rowY + (slotH - h) / 2;
            return `<image href="${d.src}" x="${cx - w / 2}" y="${y}" width="${w}" height="${h}" filter="url(#ink)"/>`
              + caption(cx - 1, 2, rowY + (slotH + tallest) / 2 + 0.3, `${d.what.toUpperCase()}: ${d.label}`);
          }).join('');
      }
      const body = pic + (photo ? sample : '') + dv.svg + drawings
        + caption(front.x, front.w, A.y + topH - 0.1, `TYPICAL DOOR (${scaleName(dv.scale)})`)
        + (sec ? caption(sec.x, sec.w, A.y + A.h - 0.1, 'FRAMING BEAD AND PANEL, SECTION (FULL SIZE)') : '')
        + `<line x1="${A.x}" y1="${A.y + topH + 0.15}" x2="${A.x + A.w}" y2="${A.y + topH + 0.15}" stroke="#bbb" stroke-width="0.008"/>`
        + notes;
      sheets.push(sheet(p, s, doorNo, 'Door style', 'As noted', body));
    }
  }
  if (profiles.length) {
    // With crown on the casework, the profiles share the sheet with the whole top detail: the crown, the
    // sub-crown and nailer it sits on, and the top of the cabinet, in section at the ceiling
    const crowned = p.cabinets.find((c) => c.crown && c.kind !== 'mantel' && c.kind !== 'pilaster' && !c.island);
    const topSec = crowned ? inView('crown-detail', 'Crown detail', () => wallSection(p, crowned.wall, suggestedCut(p, crowned.wall), { x: A.x + A.w * 0.42, y: A.y, w: A.w * 0.58, h: A.h - 0.6 }, 'top')) : null;
    const body = topSec
      ? profileViews(profiles, { ...A, w: A.w * 0.4 }) + topSec.svg
        + `<line class="thin" x1="${A.x + A.w * 0.41}" y1="${A.y}" x2="${A.x + A.w * 0.41}" y2="${A.y + A.h}"/>`
        + `<text x="${A.x + A.w * 0.71}" y="${A.y + A.h - 0.3}" font-size="0.13" font-weight="700" text-anchor="middle">CROWN AT THE TOP OF THE CABINETS</text>`
        + `<text x="${A.x + A.w * 0.71}" y="${A.y + A.h - 0.13}" font-size="0.09" text-anchor="middle">In section: crown, sub-crown and the top of the cabinet · ${esc(scaleName(topSec.scale))}</text>`
      : profileViews(profiles, A);
    sheets.push(sheet(p, s, profNo, 'Moulding & beadboard profiles', 'As noted', body));
  }
  furnitureOf(p).forEach((t, i) => {
    const no = tableNos[i];
    const fs = s.paper === 'tabloid' ? 0.11 : 0.09;
    // The client's set: plan and elevations, and the piece in 3D where the shop's edge section goes
    const v = tableSheetViews(t, A, 0.74, false);
    const notes = html({ x: A.x + A.w * 0.76, y: A.y, w: A.w * 0.24, h: A.h }, `<h2>${esc(t.name)}</h2><p>${esc(tableScope(t).replace(/^[^:]*:\s*/, '').replace(/^./, (c) => c.toUpperCase()))}</p>${t.notes ? `<p>${esc(t.notes)}</p>` : ''}<p class="small">Drawings show design intent; final sizes are confirmed before the lumber is milled.</p>`, fs);
    const w = A.w * 0.74, top = A.h * 0.5;
    const wood = woodColor(t.species) ?? p.finishes.wood ?? '#b98a5a';
    const iso = furnitureIso(tableParts(t), { x: A.x + w * 0.5 + 0.2, y: A.y + top + 0.1, w: w * 0.5 - 0.4, h: A.h - top - 0.6 }, wood, 'right')
      + `<text x="${A.x + w * 0.75}" y="${A.y + A.h - 0.2}" font-size="0.12" font-weight="700" text-anchor="middle">3D VIEW</text>`;
    sheets.push(sheet(p, s, no, t.name, scaleName(v.scale), v.svg + iso + notes));
  });
  pieces.forEach((pc, i) => {
    const fs = s.paper === 'tabloid' ? 0.11 : 0.09;
    const v = pieceSheetViews(pc, A, 0.74);
    const notes = html({ x: A.x + A.w * 0.76, y: A.y, w: A.w * 0.24, h: A.h }, `<h2>${esc(pc.name)}</h2><p>${esc(pc.size)}</p><p>${esc(pc.scope.replace(/^[^:]*:\s*/, '').replace(/^./, (x) => x.toUpperCase()))}</p>${pc.notes ? `<p>${esc(pc.notes)}</p>` : ''}${pc.kind === 'bed' ? '<p class="small">The mattress is shown dashed, for size; it isn’t part of the bed.</p>' : ''}<p class="small">Drawings show design intent; final sizes are confirmed before the lumber is milled.</p>`, fs);
    sheets.push(sheet(p, s, pieceNos[i], pc.name, scaleName(v.scale), v.svg + notes));
  });
  // Lighting chosen on any cabinet brings its spec sheet along
  if (spec) sheets.push(sheet(p, s, specNo, 'Cabinet lighting', 'No scale', html({ x: A.x, y: A.y, w: A.w, h: A.h }, spec, s.paper === 'tabloid' ? 0.11 : 0.09)));
  return sheets;
}

/**
 * The customer's schedule and selections, as kitchen design sets have them: what was chosen (paint
 * color with a swatch, door style, hardware, mouldings, lighting), then every cabinet on the
 * drawings by its tag, in plain words, with its size.
 */
function scheduleSheet(p: Project, A: Frame, fs: number): string {
  const swatch = (hex?: string) => (hex ? `<span style="display:inline-block;width:1.6em;height:1em;background:${esc(hex)};border:1px solid #888;vertical-align:middle;margin-right:.4em"></span>` : '');
  const sel = jobCallouts(p, 'customer').map((t) => `<li>${t.startsWith('Paint:') ? swatch(p.finishes.paint) : ''}${esc(t)}</li>`).join('');
  const profs = profileItems(p).map((x) => `<li>${esc(x.title)}</li>`).join('');
  const lights = lightingSpecHtml(p) ? '<li>Cabinet lighting: see its sheet</li>' : '';
  const rows = wallOrder.flatMap((w) => cabinetsOn(p, w).map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(wallNames[w])}</td><td>${esc(scopeLine(c, p).replace(/^[^:]*:\s*/, '').replace(/^./, (x) => x.toUpperCase()))}</td><td>${fmt(c.width)} W × ${fmt(c.height)} H × ${fmt(c.depth)} D</td></tr>`)).join('');
  const left = `<h2>Selections</h2><ul>${sel}${lights}</ul>${profs ? `<h3>Mouldings</h3><ul>${profs}</ul>` : ''}
    <p class="small">Colors on screen and in print are close but not exact; the finish is matched to a sample before painting.</p>`;
  const right = `<h2>Schedule</h2><p class="small">Every piece on the drawings, by the tag on the plan and elevations.</p><table class="parts sched"><thead><tr><th>Tag</th><th>Wall</th><th>What it is</th><th>Size</th></tr></thead><tbody>${rows}</tbody></table>`;
  return html({ x: A.x, y: A.y, w: A.w * 0.3, h: A.h }, left, fs) + html({ x: A.x + A.w * 0.32, y: A.y, w: A.w * 0.68, h: A.h }, right, fs * 0.9);
}

/** The four table views laid out across the left part of a sheet (frac of its width). */
function tableSheetViews(t: DiningTable, A: Frame, frac: number, section = true) {
  const w = A.w * frac, top = A.h * 0.5;
  return tableViews(t, {
    plan: { x: A.x, y: A.y, w: w * 0.45, h: top },
    side: { x: A.x + w * 0.45, y: A.y, w: w * 0.55, h: top },
    // Without the section, the end elevation takes the bottom row
    end: { x: A.x, y: A.y + top, w: w * 0.5, h: A.h - top },
    section: section ? { x: A.x + w * 0.5, y: A.y + top, w: w * 0.5, h: A.h - top } : null,
  });
}

/** A bed's or case piece's three views across the left part of a sheet: front and side over the plan. */
function pieceSheetViews(pc: Piece, A: Frame, frac: number) {
  const w = A.w * frac, top = A.h * 0.55;
  return pieceViews(pc, {
    front: { x: A.x, y: A.y, w: w * 0.45, h: top },
    side: { x: A.x + w * 0.45, y: A.y, w: w * 0.55, h: top },
    plan: { x: A.x, y: A.y + top, w, h: A.h - top },
  });
}

/* ---------- Shop set ---------- */

const kinds: Record<Cabinet['kind'], string> = { base: 'Base', wall: 'Wall', tall: 'Tall', pilaster: 'Pilaster', shelf: 'Floating shelf', mantel: 'Mantel' };

function installNotes(p: Project, wall: WallId): string {
  const cs = cabinetsOn(p, wall);
  const floor = cs.filter((c) => c.elevation < 6 && c.kind !== 'shelf');
  const uppers = cs.filter((c) => !floor.includes(c));
  const L = wallLength(p.room, wall);
  const gaps: string[] = [];
  const pts = [0, ...floor.flatMap((c) => [c.offset, c.offset + c.width]), L].sort((a, b) => a - b);
  for (let i = 0; i + 1 < pts.length; i += 2) if (pts[i + 1] - pts[i] > 0.25) gaps.push(`${fmt(pts[i + 1] - pts[i])} at ${fmt(pts[i])} from the left`);
  const li = (c: Cabinet) => `<li><b>${esc(c.name)}</b> ${kinds[c.kind]} ${fmt(c.width)} W × ${fmt(c.height)} H × ${fmt(c.depth)} D${c.elevation > 0.5 ? `, bottom at ${fmt(c.elevation)} AFF` : ''}${(c.scribeLeft ?? 0) || (c.scribeRight ?? 0) ? `; scribe ${[c.scribeLeft ? `left ${fmt(c.scribeLeft)}` : '', c.scribeRight ? `right ${fmt(c.scribeRight)}` : ''].filter(Boolean).join(', ')}` : ''}</li>`;
  return `${wallNotes(p, wall, 'shop')}<h2>${esc(wallNames[wall])}: install order</h2>
    <ol>${[...floor, ...uppers].map(li).join('')}</ol>
    ${gaps.length ? `<h3>Open space along the floor</h3><ul>${gaps.map((g) => `<li>${g}</li>`).join('')}</ul>` : ''}
    <p class="small">Set bases level from the high point of the floor. Heights are above finished floor (AFF).</p>`;
}

function cabinetHeader(p: Project, c: Cabinet, same: Cabinet[] = [c]): string {
  const s = eff(c, p.settings);
  const style = styleById(s.doorStyleId);
  const where = (x: Cabinet) => `${wallNames[x.wall]}, ${fmt(x.offset)} from the left${x.elevation > 0.5 ? `, ${fmt(x.elevation)} AFF` : ''}`;
  const bits = [
    c.kind === 'mantel' && mantelOf(c).upper.on ? `${kinds[c.kind]}, ${fmt(c.width)} W × ${fmt(upperTop(c))} H overall (shelf top at ${fmt(c.height)}) × ${fmt(c.depth)} D` : `${kinds[c.kind]}, ${fmt(c.width)} W × ${fmt(c.height)} H × ${fmt(c.depth)} D`,
    c.kind === 'mantel' ? `${mantelOf(c).species}, paint grade; ${fuelLabel[mantelOf(c).fuel].toLowerCase()}` : `${style.name} ${s.doorMount === 'inset' ? 'inset' : 'overlay'}; face frame ${fmt(s.ffThickness)} ${p.settings.woodSpecies}`,
    baseLabel(c) ?? (c.kind === 'base' || c.kind === 'tall' ? `${fmt(s.toeKickHeight)} toe kick` : ''),
  ].filter(Boolean);
  // Restrictors are per cabinet (hardware, not the build): each one named on a shared drawing
  const notes = [
    ...forAudience(cabinetCallouts(p, c), 'shop').filter((n) => !n.text.startsWith(RESTRICTOR_NOTE) && n.text.toLowerCase() !== (baseLabel(c) ?? '').toLowerCase()),
    ...same.flatMap((x) => forAudience(cabinetCallouts(p, x), 'shop').filter((n) => n.text.startsWith(RESTRICTOR_NOTE)).map((n) => ({ ...n, text: same.length > 1 ? `${x.name}: ${n.text}` : n.text }))),
  ];
  const make = same.length > 1 ? `<p class="big">Make ${same.length}</p><ul>${[...same].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((x) => `<li><b>${esc(x.name)}</b>: ${esc(where(x))}</li>`).join('')}</ul>` : `<p>${esc(where(c))}</p>`;
  return `<h2>${esc([...same].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((x) => x.name).join(', '))}</h2>${make}<p>${bits.map(esc).join('<br>')}</p>${notes.length ? `<h3>Notes</h3><ul>${notes.map((n) => `<li>${esc(n.text)}</li>`).join('')}</ul>` : ''}`;
}

/**
 * Cabinets built exactly alike share a drawing: same parts at the same sizes, the same notes and
 * the same hardware. Kept in wall order, each group at its first cabinet.
 */
export function shopGroups(p: Project): Cabinet[][] {
  const groups = new Map<string, Cabinet[]>();
  // Pilasters: the same build (frame, panels, capital, plinth) with every size within 1/8"
  const pil: { build: string; sizes: number[]; group: Cabinet[] }[] = [];
  for (const w of wallOrder) for (const c of cabinetsOn(p, w)) {
    if (c.kind === 'pilaster') {
      const b = pilasterBuild(p, c);
      const g = pil.find((x) => x.build === b.build && x.sizes.length === b.sizes.length && x.sizes.every((v, i) => Math.abs(v - b.sizes[i]) <= 0.126));
      if (g) g.group.push(c);
      else { const group = [c]; pil.push({ ...b, group }); groups.set(`pilaster:${pil.length}`, group); }
      continue;
    }
    const key = exactKey(p, c);
    const g = groups.get(key);
    if (g) g.push(c); else groups.set(key, [c]);
  }
  // A group of pilasters leads with the most common variant; the sheet lists how the others differ
  return [...groups.values()].map((g) => {
    if (g.length < 3 || g[0].kind !== 'pilaster') return g;
    const keys = g.map((c) => exactKey(p, c));
    const count = (k: string) => keys.filter((x) => x === k).length;
    const lead = g[keys.reduce((best, k, i) => (count(k) > count(keys[best]) ? i : best), 0)];
    return [lead, ...g.filter((c) => c !== lead)];
  });
}

/** Sizes to the 1/64": two pieces a thousandth apart are the same piece. */
const r64 = (x: number) => Math.round(x * 64) / 64;
const partLines = (p: Project, c: Cabinet, round: (x: number) => number, skip: (name: string) => boolean = () => false) =>
  partRows(partsOf(p, c)).filter(({ part }) => !skip(part.name)).map(({ part, qty }) => [qty, part.name, part.role, part.length, part.width, part.thickness, part.material, part.species ?? '', part.sheet ?? '', part.note ?? '', part.order ? JSON.stringify(part.order) : ''].join('|').replace(/\d+\.\d+/g, (n) => String(round(+n))));
/** Built exactly alike: the same parts at the same sizes and the same notes. */
function exactKey(p: Project, c: Cabinet): string {
  const notes = forAudience(cabinetCallouts(p, c), 'shop').map((n) => n.text).filter((t) => !t.startsWith(RESTRICTOR_NOTE));
  return [c.kind, r64(c.width), r64(c.height), r64(c.depth), baseLabel(c) ?? '', ...partLines(p, c, r64).sort(), ...notes].join('\n');
}
/** The base trim on a pilaster's plinth is fitted on site to what's beside it: not part of how it's built. */
const siteTrim = (name: string) => /^(baseboard|base cap)\b/i.test(name);
/**
 * Pilasters built alike, to the 1/8": the same frame, panels, capital and plinth. The baseboard and base
 * cap that wrap the plinth (square at a wall, returned beside casework) and a 1/16" of width from the
 * layout don't make another pilaster to draw; the sheet lists them.
 */
function pilasterBuild(p: Project, c: Cabinet): { build: string; sizes: number[] } {
  const lines = partLines(p, c, (x) => x, siteTrim).sort((a, b) => a.replace(/\d+\.\d+|\d+/g, '#').localeCompare(b.replace(/\d+\.\d+|\d+/g, '#')));
  const all = [c.width, c.height, c.depth, ...lines.flatMap((l) => (l.match(/\d+(\.\d+)?/g) ?? []).map(Number))];
  return { build: lines.map((l) => l.replace(/\d+(\.\d+)?/g, '#')).join('\n'), sizes: all };
}

/** For a group of pilasters drawn once: how each differs from the drawn one, in a line: its width, and how its base trim ends. */
function pilasterDifferences(p: Project, same: Cabinet[]): string[] {
  if (same.length < 2 || same[0].kind !== 'pilaster') return [];
  const lead = same[0];
  const trim = (c: Cabinet) => partsOf(p, c).filter((x) => siteTrim(x.name));
  const returns = (c: Cabinet, side: 'left' | 'right') => trim(c).some((x) => /return/i.test(x.name) && (x.note ?? '').startsWith(side));
  const front = (c: Cabinet) => trim(c).find((x) => /^baseboard on plinth$/i.test(x.name));
  const out: string[] = [];
  for (const c of [...same.slice(1)].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    const bits: string[] = [];
    if (Math.abs(c.width - lead.width) > 1 / 64) bits.push(`${fmt(c.width)} wide, so its rails, panels${(c.pilaster?.capital ?? 3.5) > 0 ? ' and capital' : ''}${c.pilaster?.wrap && c.pilaster?.seat ? ', plinth block and cap' : ''} are ${fmt(Math.abs(c.width - lead.width))} ${c.width < lead.width ? 'narrower' : 'wider'}`);
    for (const side of ['left', 'right'] as const) {
      const was = returns(lead, side), is = returns(c, side);
      if (was && !is) bits.push(`base trim square to the wall on the ${side}, no return there`);
      if (!was && is) bits.push(`base trim returns on the ${side}`);
    }
    const f = front(c), lf = front(lead);
    if (f && lf && Math.abs(f.length - lf.length) > 1 / 64) bits.push(`baseboard and cap across the front ${fmt(f.length)}`);
    if (bits.length) out.push(`${c.name}: ${bits.join('; ')}`);
  }
  return out;
}

/** The order of work for a case, from how it's built. */
/** A pilaster's order of work, in the shop and at install. */
function pilasterSteps(p: Project, c: Cabinet): string[] {
  const parts = partsOf(p, c);
  const returns = parts.some((x) => x.name.endsWith('return') && x.role === 'side');
  const box = parts.some((x) => x.name === 'Pilaster side');
  const shallow = returns && !box;
  const ps = c.pilaster ?? {};
  const seat = (ps as { seat?: number }).seat ?? 0;
  const steps = [
    'Mill the stiles and rails to size. Cut the rabbet on the back inside edge of each stile and rail for the panel (sizes in the parts list).',
    'Assemble the face frame with glue and pocket screws from the back; check it square and flat, then sand the joints flush on the front.',
    'Set the 1/4" MDF panels into the rabbets from the back; a bead of glue in the rabbet and a few pin nails hold them (MDF won’t move).',
    ...(box ? ['Build the box: glue and staple the nailers between the sides, at the back, top and bottom. Check the diagonals.', 'Glue and nail the face frame to the front edges of the sides, flush (or proud the same amount) on both sides.']
      : shallow ? ['Glue the solid returns to the back of the face frame at its outside edges, flush with the outside, clamped every 8"–10".', 'Fasten to the wall or chimney face through the returns or blocking behind them; fill and sand.']
      : ['No box: the finished face (stiles, rails and panel) goes on between the cabinets at install, standing proud of their faces as drawn.', ...(returns ? ['Glue the solid returns to the back of the stiles at their outside edges, flush with the outside.'] : [])]),
    ...(parts.some((x) => x.name === 'Capital block') ? ['Glue and nail the capital block on top, flush at the back, standing proud of the face frame as drawn.'] : []),
    ...(parts.some((x) => x.name.startsWith('Plinth block')) ? [seat > 0 ? `Before the pilaster: run the baseboard straight along the front of the bookcases, through where the pilaster goes. The pilaster stands on top of it (its frame starts ${fmt(seat)} up).` : 'Glue and nail the plinth block at the bottom; the base moulding wraps it at install.'] : []),
    box ? 'At install: set it plumb between its neighbours, screw through the case sides into the cabinets beside it (screws hidden inside the cabinets), and through the nailers into the wall studs.'
      : 'At install: set the face plumb, its top level with the frames beside it, and fasten it to the cabinets on each side from inside them (blocking or cleats behind the stiles as needed). Scribe a stile to the wall where it meets one.',
    ...((ps as { wrap?: unknown }).wrap ? [seat > 0 ? 'After install: glue and nail the plinth block to the front of the baseboard under the pilaster, centered, its ends square and showing. Then run the base cap along the top of the baseboard and wrap it around the plinth block, mitered at the front corners, back to the baseboard each side (lengths in the parts list).' : 'After install: run the baseboard and base cap around the plinth, mitered at the front corners, back to the casework beside it (lengths in the parts list).'] : []),
    ...(c.crown ? ['Crown goes on last, with the run across the cabinets (mouldings list).'] : []),
    'Fill nail holes, caulk the inside corners, sand, prime and paint with the millwork.',
  ];
  return steps;
}

/** A mantel's order of work. */
function mantelSteps(p: Project, c: Cabinet): string[] {
  const m = mantelOf(c);
  const parts = partsOf(p, c);
  return [
    ...(parts.some((x) => x.name === 'Chimney framing') ? ['On site: frame the chimney box (see Built on site), level and plumb, the insert opening framed to the insert’s manual. Electrician runs the outlet inside the box per the manual.', 'Skin the framing with the 3/4" MDF facing and sides; set the screws, fill and sand.'] : []),
    'In the shop: build the leg pilasters (and the upper pilasters) like the bookcase pilasters: face frames with rabbeted stiles and rails, MDF panels from the back, solid returns.',
    'Build the frieze the same way: stiles and rails, its panel from the back.',
    'Build the shelf (see the parts list for its build-up) and ease or profile the front edge and ends.',
    'Fasten the legs to the facing, plumb and the same distance off the insert opening each side; then the frieze between them, its bottom level.',
    ...(m.neckMold ? ['Neck moulding around each leg where its panels break (mouldings list): miter the front corners, return it to the chimney.'] : []),
    'Set the shelf on the frieze and legs, level, screwed up from below through cleats; bed moulding under it, around the legs and across the frieze.',
    ...(m.upper.on ? ['Upper pilasters on the stepped-back face above the shelf; cap moulding around their tops.'] : []),
    'Baseboard and base cap around the plinths and to the wall each side (lengths in the parts list).',
    'Check the insert’s clearances to combustibles in its manual before the final fastening; fill, caulk, sand, prime and paint.',
  ];
}

function assemblySteps(p: Project, c: Cabinet, parts: Part[], sideNotes: string[]): string[] {
  const s = eff(c, p.settings);
  const has = (r: Part['role']) => parts.some((x) => x.role === r);
  const steps: string[] = [];
  const ff = parts.some((x) => x.material === 'faceframe' && x.role === 'rail');
  steps.push('Cut the parts to the list; check the sheet goods for grain direction on exposed parts.');
  if (sideNotes.length) steps.push(`Machine the sides (see the side layout): ${sideNotes.filter((n) => !/mirror/.test(n)).map((n) => n.charAt(0).toLowerCase() + n.slice(1)).join('; ')}.`);
  const notch = parts.find((x) => x.role === 'side' && /notch|Cut .* to match/i.test(x.note ?? '') && !/No toe notch/i.test(x.note ?? ''));
  if (notch) steps.push(`Cut the ${/notch/i.test(notch.note ?? '') ? 'toe notch' : 'shaped foot'} in each side.`);
  const banded = [...new Set(parts.filter((x) => x.banded && x.cut).map((x) => x.name.toLowerCase()))];
  if (banded.length) steps.push(`Edgeband the front edge of each ${banded.join(', ')}.`);
  const fasten = parts.find((x) => x.role === 'side')?.note?.split(' · ').find((t) => /glue|screw|staple|confirmat/i.test(t));
  steps.push(`Assemble the case on a flat bench: sides to ${[has('bottom') ? 'bottom' : '', has('top') ? 'top' : '', has('stretcher') ? 'stretchers' : '', parts.some((x) => x.role === 'shelf' && /dado/i.test(x.note ?? '')) ? 'fixed shelves' : ''].filter(Boolean).join(', ')}${fasten ? ` (${fasten.toLowerCase()})` : ''}.`);
  if (has('divider')) steps.push('Fit the vertical dividers in their dados before the back goes on.');
  if (has('back')) steps.push('Glue and staple the back into its rabbet; measure the diagonals to square the case before it sets.');
  const nailers = [...new Set(parts.filter((x) => x.role === 'nailer').map((x) => x.name.toLowerCase()))];
  if (nailers.length) steps.push(`Glue and screw the ${nailers.join(' and ')}.`);
  if (ff) {
    const j = s.ffJoinery ?? 'pocket';
    steps.push(`Build the face frame (${joineryLabel[j].toLowerCase()}); check it square and flat, sand the joints flush.`);
    steps.push(`Glue and nail the face frame to the case, ${s.ffOverhang > 0 ? `${fmt(s.ffOverhang)} proud of the sides where they're hidden` : 'flush to the sides'}.`);
  }
  if (has('endPanel')) steps.push('Apply the end panels (or leave for install where they scribe to the wall).');
  if (has('door') || has('drawerFront') || has('drawerBox')) {
    const hinge = hingeTypes[s.hingeType]?.name ?? s.hingeType;
    steps.push(`Hardware: ${[has('door') ? `${hinge} hinges` : '', has('drawerBox') ? `${s.drawerSlide} slides` : ''].filter(Boolean).join(', ')}. Hang doors and fronts and set the reveals at ${fmt(s.doorGap)}.`);
  }
  steps.push('Label the case with its name and wall before finishing.');
  return steps;
}

/** Where the hinge plates and slides go on this cabinet, in words, to go with the marks on its drawings. */
function hardwarePlaces(p: Project, c: Cabinet): string[] {
  const out: string[] = [];
  const parts = partsOf(p, c);
  const ffBoxes = parts.filter((x) => x.material === 'faceframe' && (x.role === 'stile' || x.role === 'rail')).flatMap((x) => x.boxes);
  const hinges = ffBoxes.length ? doorHinges(p, c, parts) : [];
  if (hinges.length) {
    const fb = Math.min(...ffBoxes.map((b) => b.min[1]));
    const by = new Map<string, { n: number; ys: number[]; edge: string }>();
    for (const h of hinges) {
      const key = `${h.edge}|${h.ys.map((y) => y.toFixed(3)).join(',')}`;
      const g = by.get(key);
      if (g) g.n++; else by.set(key, { n: 1, ys: h.ys, edge: h.edge });
    }
    for (const g of by.values()) out.push(`Hinge plates${g.n > 1 ? ` (${g.n} doors)` : ''} on the ${g.edge} stile, centered at ${g.ys.map((y) => fmt(y - fb)).join(', ')} up from the bottom of the face frame, lined up with Eagle’s cups (3" from the door’s top and bottom); marked on the face frame drawing`);
  }
  const slides = slideLines(p, c);
  if (slides.length) {
    const m = slideMount(p, c);
    if (m === 'rear') out.push(`Slides: the runner’s front screws to the back of the face frame and its back sits in a Blum rear bracket screwed to the case back, bottom edge level with the top of the rail under each drawer`);
    else if (m === 'blocked') out.push(`Slides: on blocking ${fmt(blockingThickness(p, c, parts))} thick on each side, flush with the face frame opening; heights on the side panel drawing`);
  }
  return out;
}

function hardwareList(p: Project, c: Cabinet): string {
  const h = hardwareOrder({ ...p, cabinets: [c] });
  if (!h.lines.length && !h.problems.length) return '';
  const mounting = hardwarePlaces(p, c);
  // Blum's inset-on-face-frame pairing reads like an overlay hinge in the catalog: say why it's right
  const why = (part: string) => (part === '71B3650' ? ' (Blum’s hinge for inset doors on a face frame, used with the 175H5030.21 plate; not for a half-overlay door here). Eagle bores the cups 3" from the top and bottom of each door to the cup center, middle hinges evenly between' : part === '175H5030.21' ? ' (screws to the back of the face frame stile)' : '');
  return `<h3>Hardware, each</h3><ul>${h.lines.map((l) => `<li>${l.qty} × ${esc(l.part.part)}: ${esc(l.part.description)}${esc(why(l.part.part))}</li>`).join('')}${[...h.problems, ...h.notes].map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>`
    + (mounting.length ? `<h3>Where it goes</h3><ul>${mounting.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
}

function materialName(p: Project, part: Part): string {
  const s = p.settings;
  if (part.sheet) return part.sheet;
  switch (part.material) {
    case 'box': return `${fmt(part.thickness)} case ply`;
    case 'back': return `${fmt(part.thickness)} back`;
    case 'toeSkin': return `${fmt(part.thickness)} toe kick skin`;
    case 'faceframe': return part.species ?? s.woodSpecies;
    case 'solidWood': return part.species ?? s.woodSpecies;
    case 'counter': return part.name.startsWith('Hearth') ? 'Stone (by others)' : 'Countertop (by others)';
    case 'upholstery': return 'Upholsterer';
    default: return part.material;
  }
}

/**
 * A long table split across pages: each row's printed height estimated from its text (the notes
 * column wraps), rows filled into the first page's room, then whole pages after.
 */
interface TRow { html: string; text: string[]; }
function rowInches(r: TRow, w: number, fs: number): number {
  // Share of the table's width each column tends to get: notes take the most; a char is about half the font size wide
  const per = (share: number) => Math.max(4, (share * w) / (fs * 0.5));
  const shares = r.text.length >= 8 ? [0.03, 0.05, 0.15, 0.07, 0.07, 0.06, 0.12, 0.45] : r.text.length >= 6 ? [0.05, 0.15, 0.07, 0.07, 0.06, 0.12, 0.48] : [0.06, 0.2, 0.25, 0.49];
  const lines = Math.max(1, ...r.text.map((t, i) => Math.ceil(t.length / per(shares[Math.min(i, shares.length - 1)]))));
  return lines * fs * 1.3 + fs * 0.35;
}
function pageTable(head: string, rows: TRow[], w: number, fs: number, first: number, rest: number): string[] {
  const pages: TRow[][] = [[]];
  let room = first - fs * 2.2;
  for (const r of rows) {
    const h = rowInches(r, w, fs);
    if (h > room && pages[pages.length - 1].length) { pages.push([]); room = rest - fs * 2.2; }
    pages[pages.length - 1].push(r);
    room -= h;
  }
  return pages.map((rs) => `<table class="parts"><thead>${head}</thead><tbody>${rs.map((r) => r.html).join('')}</tbody></table>`);
}

/** The parts and ordered items, as pages: the first fits `first` inches of height, the rest `rest`. */
/**
 * A size variant of a family on one sheet: its own face frame, front elevation and side (or section),
 * drawn and dimensioned from its own model, what differs from the typical build in bold, and only the
 * parts that differ, numbered as on its own labels. Everything else is built as the typical set says.
 */
function variantSheet(p: Project, s: DrawingSettings, sheets: Sheet[], A: Frame, fs: number, ts: number, fam: Family, lead: Cabinet[], same: Cabinet[], mirrors: Cabinet[][], leadSheets: string): void {
  const c = same[0];
  const byName = (g: Cabinet[]) => [...g].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const names = byName(same).map((x) => x.name).join(', ');
  const leadNames = byName(lead).map((x) => x.name).join(', ');
  const all = [same, ...mirrors];
  const fams = [fam];
  // Rows that differ from the typical build: a part at another size, material or note, or another count
  const rowKey = (r: { part: Part; qty: number }) => { const x = r.part, o = x.order; return [x.name, x.material, x.note ?? '', fmt(x.length), fmt(x.width), fmt(x.thickness), o ? [fmt(o.w), fmt(o.h), fmt(o.d ?? 0), o.spec].join('/') : '', r.qty].join('|'); };
  const typical = new Set(partRows(partsOf(p, lead[0])).map(rowKey));
  // Run parts (the toe-kick ladder, a run-long top) ride on one cabinet's list: shown on their own, for that cabinet only
  const differs = (r: { part: Part; qty: number }) => !runPart(r.part) && !typical.has(rowKey(r));
  const parts = partsOf(p, c);
  const sideDiffers = partRows(parts).some((r) => r.part.role === 'side' && differs(r));
  const label = (f: Frame, text: string) => `<text x="${f.x + f.w / 2}" y="${f.y + f.h + 0.05}" font-size="0.11" font-weight="700" text-anchor="middle">${esc(text)}</text>`;
  const viewH = A.h * 0.5;
  const f1: Frame = { x: A.x, y: A.y + 0.1, w: A.w * 0.34, h: viewH };
  const f2: Frame = { x: A.x + A.w * 0.34, y: A.y + 0.1, w: A.w * 0.33, h: viewH };
  const f3: Frame = { x: A.x + A.w * 0.67, y: A.y + 0.1, w: A.w * 0.33, h: viewH };
  const hasFrame = parts.some((x) => x.material === 'faceframe' && (x.role === 'stile' || x.role === 'rail'));
  const ff = hasFrame ? inView(`ff:${c.id}`, `${names} face frame`, () => faceFrameView(p, c, f1)) : null;
  const fe = inView(`front:${c.id}`, `${names} front elevation`, () => frontElevation(p, c, ff ? f2 : { ...f1, w: A.w * 0.67 }));
  const third = sideDiffers ? inView(`side:${c.id}`, `${names} side panel`, () => sidePanelLayout(p, c, f3)!) : inView(`sec:${c.id}`, `${names} section`, () => sideSection(p, c, f3));
  const labels = (ff ? label(f1, `FACE FRAME (${scaleName(ff.scale)})`) : '') + label(ff ? f2 : { ...f1, w: A.w * 0.67 }, `FRONT ELEVATION (${scaleName(fe.scale)})`)
    + label(f3, `${sideDiffers ? 'LEFT SIDE, INSIDE FACE' : 'SECTION, FROM THE LEFT'} (${scaleName(third.scale)})`);
  // What differs, from the families model: sizes in bold, the rest listed
  const where = (x: Cabinet) => `${wallNames[x.wall]}, ${fmt(x.offset)} from the left${x.elevation > 0.5 ? `, ${fmt(x.elevation)} AFF` : ''}`;
  const lines = all.map((g, k) => {
    const v = familyOf(fams, g[0].id);
    const ex = v ? v.exceptions.filter((e) => e.what !== 'part') : [];
    const exHtml = ex.map((e) => (e.what === 'width' || e.what === 'height' || e.what === 'depth' ? `<span class="x">${esc(e.text)} ◆</span>` : esc(e.text))).join(' · ');
    const head = k === 0 ? '' : `<b>Mirror image of ${esc(names)}</b>: build it opposite hand from these drawings. `;
    return `<li><b>${esc(byName(g).map((x) => x.name).join(', '))}</b>${g.length > 1 ? ` (make ${g.length})` : ''}: ${head}${exHtml || 'differs only in the parts listed'}<div class="small">${byName(g).map((x) => esc(where(x))).join('; ')}</div></li>`;
  }).join('');
  const total = all.reduce((t, g) => t + g.length, 0);
  const info = `<h2>${esc(all.map((g) => byName(g).map((x) => x.name).join(', ')).join(' / '))}: family ${esc(fam.key)}</h2>`
    + `<p class="big">Make ${total}</p>`
    + `<p>Built like the typical <b>${esc(leadNames)}</b> (${esc(leadSheets)}): same construction, joinery, hardware and order of work. Only what's on this sheet differs.</p><ul>${lines}</ul>`;
  const lowY = A.y + viewH + 0.35, lowH = A.h - viewH - 0.35;
  const make = same.length;
  const pages = partsTablePages(p, c, make, A.w * 0.62, ts, lowH - 0.2, A.h - 0.45, { only: differs, noMolds: true });
  const table = html({ x: A.x + A.w * 0.38, y: lowY, w: A.w * 0.62, h: lowH }, `<h3>Parts that differ from ${esc(leadNames)}</h3><p class="small">Every other part as on ${esc(leadSheets)}.${mirrors.length ? ' The mirror image has these parts too, handed.' : ''}</p>` + pages[0] + (pages.length > 1 ? '<p class="small">Continued on the next sheet.</p>' : ''), ts);
  const first = `S${sheets.length + 1}`;
  sheets.push(sheet(p, s, first, `${names}${mirrors.length ? ` / ${mirrors.map((g) => byName(g).map((x) => x.name).join(', ')).join(' / ')}` : ''} (family ${fam.key})`, ff ? scaleName(ff.scale) : scaleName(fe.scale),
    (ff?.svg ?? '') + fe.svg + third.svg + labels + html({ x: A.x, y: lowY, w: A.w * 0.36, h: lowH }, info, fs) + table));
  pages.slice(1).forEach((pg, i) => sheets.push(sheet(p, s, `S${sheets.length + 1}`, `${names} parts that differ (continued)`, 'No scale',
    html({ x: A.x, y: A.y, w: A.w, h: A.h }, `<h2>${esc(names)}: parts that differ, continued (${i + 2} of ${pages.length})</h2>${pg}<p class="small">Drawings on ${first}.</p>`, ts))));
  // Run parts carried by any of these cabinets, each list under the cabinet that carries it; short
  // lists share one sheet (counted at two lines a row, as their notes run long)
  const carriers = all.flatMap((g) => byName(g)).filter((x) => partsOf(p, x).some(runPart));
  const blocks = carriers.map((x) => {
    const rp = partsTablePages(p, x, 1, A.w, ts, A.h - 0.6, A.h - 0.45, { only: (r) => runPart(r.part), noMolds: true });
    const rows = partRows(partsOf(p, x).filter(runPart)).length;
    return { x, rp, lines: rows * 2 + 6 };
  });
  const cap = (A.h - 0.3) / (ts * 1.5);
  const head = (x: Cabinet) => `<h3>${esc(x.name)}: run parts</h3><p class="small">For the whole run, listed with ${esc(x.name)} only (not on its mirror or the typical build).</p>`;
  let pack: typeof blocks = [];
  const flush = () => {
    if (!pack.length) return;
    sheets.push(sheet(p, s, `S${sheets.length + 1}`, `${pack.map((b) => b.x.name).join(', ')} run parts`, 'No scale',
      html({ x: A.x, y: A.y, w: A.w, h: A.h }, `<h2>Run parts</h2><p class="small">Drawings on ${first}.</p>${pack.map((b) => head(b.x) + b.rp[0]).join('')}`, ts)));
    pack = [];
  };
  for (const b of blocks) {
    if (b.rp.length > 1) {
      flush();
      b.rp.forEach((pg, i) => sheets.push(sheet(p, s, `S${sheets.length + 1}`, `${b.x.name} run parts`, 'No scale',
        html({ x: A.x, y: A.y, w: A.w, h: A.h }, `<h2>${esc(b.x.name)}: run parts (${i + 1} of ${b.rp.length})</h2><p class="small">Drawings on ${first}.</p>${i === 0 ? head(b.x) : ''}${pg}`, ts))));
      continue;
    }
    if (pack.reduce((t, x) => t + x.lines, 0) + b.lines > cap) flush();
    pack.push(b);
  }
  flush();
}

function partsTablePages(p: Project, c: Cabinet, make: number, w: number, fs: number, first: number, rest: number, opts: { noMolds?: boolean; extra?: string; extraRows?: number; /** Only these parts (a variant's differences), each keeping its own part number. */ only?: (r: { part: Part; qty: number }) => boolean } = {}): string[] {
  const rows = partRows(partsOf(p, c));
  const keep = opts.only ?? (() => true);
  const cut = rows.filter((r) => r.part.cut);
  const bought = rows.filter((r) => !r.part.cut && r.part.role !== 'counter' && r.part.order && keep(r));
  const site = rows.filter((r) => !r.part.cut && r.part.role !== 'counter' && !r.part.order && keep(r));
  const q = (n: number) => (make > 1 ? `${n} <span class="small">(${n * make})</span>` : `${n}`);
  const size = (part: Part) => { const o = part.order; return o ? `${fmt(o.w)} W × ${fmt(o.h)} H${o.d ? ` × ${fmt(o.d)} D` : ''}` : `${fmt(part.length)} × ${fmt(part.width)}`; };
  const cutRows: TRow[] = cut.map((r, i) => ({ html: `<tr><td><b>${i + 1}</b></td><td>${q(r.qty)}</td><td>${esc(r.part.name)}</td><td>${fmt(r.part.length)}</td><td>${fmt(r.part.width)}</td><td>${fmt(r.part.thickness)}</td><td>${esc(materialName(p, r.part))}</td><td>${esc(r.part.note ?? '')}</td></tr>`, text: ['', '', r.part.name, '', '', '', materialName(p, r.part), r.part.note ?? ''] })).filter((_, i) => keep(cut[i]));
  const lead = `<p class="small"># is the part number: on the cut diagrams and labels it reads ${esc(c.name)}-1, ${esc(c.name)}-2…${make > 1 ? ' (each cabinet’s own name)' : ''}.${make > 1 ? ` Quantities are for one; (all ${make}) in brackets.` : ''}</p>`;
  const pages = pageTable('<tr><th>#</th><th>Qty</th><th>Part</th><th>Length</th><th>Width</th><th>Thick</th><th>Material</th><th>Notes</th></tr>', cutRows, w, fs, first - (lead ? fs * 1.5 : 0), rest);
  pages[0] = lead + pages[0];
  if (bought.length) {
    const ordered = `<h3>Eagle items: design sizes (order sizes are on the Eagle RFQ)</h3><table class="parts"><thead><tr><th>Qty</th><th>Item</th><th>Size</th><th>Spec</th></tr></thead><tbody>${bought.map((r) => `<tr><td>${q(r.qty)}</td><td>${esc(r.part.name)}</td><td>${size(r.part)}</td><td>${esc(r.part.order?.spec ?? r.part.note ?? '')}</td></tr>`).join('')}</tbody></table>`;
    // On the last page if it fits, else a page of its own
    const used = (pages.length === 1 ? first : rest) - pageRoomLeft(pages[pages.length - 1], cutRows, w, fs, pages.length === 1 ? first : rest);
    const need = (bought.length + 3) * fs * 1.6;
    if (used + need <= (pages.length === 1 ? first : rest)) pages[pages.length - 1] += ordered; else pages.push(ordered);
  }
  if (site.length) {
    const html = `<h3>Built on site</h3><table class="parts"><thead><tr><th>Qty</th><th>Item</th><th>Size</th><th>How</th></tr></thead><tbody>${site.map((r) => `<tr><td>${q(r.qty)}</td><td>${esc(r.part.name)}</td><td>${fmt(r.part.length)} × ${fmt(r.part.width)}</td><td>${esc(r.part.note ?? '')}</td></tr>`).join('')}</tbody></table>`;
    pages[pages.length - 1] += html;
  }
  if (opts.extra) {
    const cap = pages.length === 1 ? first : rest;
    const used = cap - pageRoomLeft(pages[pages.length - 1], cutRows, w, fs, cap);
    if (used + (opts.extraRows ?? 10) * fs * 1.5 <= cap) pages[pages.length - 1] += opts.extra; else pages.push(opts.extra);
  }
  const molds = opts.noMolds ? { html: '', rows: 0 } : moldingsTable(p, c, make);
  if (molds.rows) {
    const cap = pages.length === 1 ? first : rest;
    const used = cap - pageRoomLeft(pages[pages.length - 1], cutRows, w, fs, cap) + (bought.length && pages[pages.length - 1].includes('Eagle items: design sizes') ? (bought.length + 3) * fs * 1.6 : 0);
    if (used + (molds.rows + 3) * fs * 1.6 <= cap) pages[pages.length - 1] += molds.html; else pages.push(molds.html);
  }
  return pages;
}
/**
 * The mouldings on one cabinet, piece by piece: what it is, the profile, the length and how each end
 * is cut. Lengths are to the long point of a miter on an outside corner, the short point on an inside one.
 */
function moldingsTable(p: Project, c: Cabinet, make = 1): { html: string; rows: number } {
  let pieces: MoldPiece[] = [];
  try { pieces = cabinetMoldings(c, eff(c, p.settings), resolveEnds(p.room, p.cabinets, c)); } catch { pieces = []; }
  // Moulding already on the parts list (a pilaster's wrapped base cap, milled in the shop) isn't listed twice
  const listed = new Set(partsOf(p, c).map((x) => x.name));
  if (listed.has('Base cap on plinth') || listed.has('Base cap')) pieces = pieces.filter((x) => x.kind !== 'baseMold');
  if (!pieces.length) return { html: '', rows: 0 };
  const cutWord = (k?: string) => (k === 'out' ? 'outside miter' : k === 'in' ? 'inside miter' : 'square');
  const ends = (x: MoldPiece) => {
    const [a, b] = x.cut ?? ['square', 'square'];
    if (x.along === 'z') return `back ${cutWord(a)}, front ${cutWord(b)}`;
    return a === b ? `${cutWord(a)} both ends` : `left ${cutWord(a)}, right ${cutWord(b)}`;
  };
  const where = (x: MoldPiece) => x.where ?? (x.vertical ? 'up the side' : x.facing === 'front' ? 'across the front' : x.facing === 'left' ? 'left end return' : x.facing === 'right' ? 'right end return' : 'back');
  const rows = new Map<string, { x: MoldPiece; n: number }>();
  for (const x of pieces) {
    const key = [x.label ?? x.kind, x.num, Math.round(x.length * 16), where(x), ends(x)].join('|');
    const r = rows.get(key); if (r) r.n++; else rows.set(key, { x, n: 1 });
  }
  const q = (n: number) => (make > 1 ? `${n} <span class="small">(${n * make})</span>` : `${n}`);
  const body = [...rows.values()].map(({ x, n }) => {
    const pr = profileByNum(x.num);
    return `<tr><td>${q(n)}</td><td>${esc(x.label ?? moldLabel[x.kind] ?? x.kind)}</td><td>${esc(pr ? profileLabel(pr) : x.num)}</td><td>${fmt(x.length)}</td><td>${esc(where(x))}</td><td>${esc(ends(x))}</td></tr>`;
  }).join('');
  return { rows: rows.size, html: `<h3>Mouldings</h3><p class="small">Cut lengths. Miters are 45°; an outside miter's length is on the moulding's face, an inside miter's on its back.</p><table class="parts molds"><thead><tr><th>Qty</th><th>Moulding</th><th>Profile</th><th>Length</th><th>Where</th><th>Ends</th></tr></thead><tbody>${body}</tbody></table>` };
}

/** How much room a page's rows leave (rough, the same estimate as pageTable). */
function pageRoomLeft(page: string, all: TRow[], w: number, fs: number, cap: number): number {
  const on = all.filter((r) => page.includes(r.html));
  return cap - fs * 2.2 - on.reduce((t, r) => t + rowInches(r, w, fs), 0);
}

/* ---------- The installation set ---------- */

/**
 * For the install crew, nothing about building the boxes: the floor plan, then each wall's elevation
 * with what the crew sets out and checks on site: each cabinet's tag and left edge from the wall's left
 * corner, mounting heights, fillers and scribes, blocking behind uppers and tall cabinets, where the
 * pulls go, what needs power, and what gets cut to fit in the field.
 */
export function installSet(p: Project, s: DrawingSettings): Sheet[] {
  beginEdits(s.edits);
  beginMarks(s);
  try {
    const A = area(s.paper);
    const fs = s.paper === 'tabloid' ? 0.11 : 0.095;
    const walls = wallOrder.filter((w) => cabinetsOn(p, w).length > 0);
    const sheets: Sheet[] = [];
    const plan = inView('inst-plan', 'Floor plan', () => floorPlan(p, { ...A, w: A.w * 0.7 }));
    sheets.push(sheet(p, s, 'I1', 'Install: floor plan', scaleName(plan.scale), plan.svg + html({ x: A.x + A.w * 0.72, y: A.y, w: A.w * 0.28, h: A.h }, installGeneral(p) + (s.installNotes ? `<h3>Standard installation notes</h3><p>${esc(s.installNotes).replace(/\n/g, '<br>')}</p>` : ''), fs)));
    walls.forEach((w, i) => {
      const e = inView(`inst-elev:${w}`, `${wallNames[w]} install`, () => wallElevation(p, w, { ...A, w: A.w * 0.7 }, 'install'));
      sheets.push(sheet(p, s, `I${i + 2}`, `Install: ${wallNames[w].toLowerCase()}`, scaleName(e.scale), e.svg + html({ x: A.x + A.w * 0.72, y: A.y, w: A.w * 0.28, h: A.h }, installWall(p, w), fs)));
    });
    return sheets;
  } finally { endEdits(); }
}

/** For the whole job: how heights are measured, and what's checked before anything is fixed. */
function installGeneral(p: Project): string {
  const walls = wallOrder.filter((w) => cabinetsOn(p, w).length > 0);
  return `<h2>Install</h2>
    <p>Heights are above the finished floor (AFF), from the high point of the floor along each run. Left edges are from each wall’s left corner, looking at the wall.</p>
    <h3>Before setting anything</h3>
    <ul><li>Check the floor’s high point and each wall’s length against the drawings.</li><li>Find the studs or blocking behind every upper and tall cabinet (each wall’s sheet says where).</li><li>Electrical boxes and plumbing where the elevations show them.</li></ul>
    <h3>Walls</h3><ul>${walls.map((w) => `<li>${esc(wallNames[w])}: ${fmt(wallLength(p.room, w))}, ${cabinetsOn(p, w).length} cabinets</li>`).join('')}</ul>`;
}

/** Ranges along a wall merged where they touch. */
const merged = (spans: [number, number][]) => [...spans].sort((a, b) => a[0] - b[0]).reduce<[number, number][]>((out, s) => { const last = out[out.length - 1]; if (last && s[0] <= last[1] + 0.5) last[1] = Math.max(last[1], s[1]); else out.push([...s]); return out; }, []);

/** One wall, for the crew: placement, heights, fillers and scribes, blocking, pulls, power, field cuts. */
function installWall(p: Project, wall: WallId): string {
  const cs = [...cabinetsOn(p, wall)].sort((a, b) => a.offset - b.offset);
  const L = wallLength(p.room, wall);
  const ceiling = p.room.height;
  const li = (c: Cabinet) => {
    const bits = [`left edge ${fmt(c.offset)} from the corner`, c.elevation > 0.5 ? `bottom ${fmt(c.elevation)} AFF, top ${fmt(c.elevation + c.height)} AFF` : `top ${fmt(c.height)} AFF`];
    if ((c.scribeLeft ?? 0) > 0) bits.push(`scribe ${fmt(c.scribeLeft!)} on the left`);
    if ((c.scribeRight ?? 0) > 0) bits.push(`scribe ${fmt(c.scribeRight!)} on the right`);
    return `<li><b>${esc(c.name)}</b> ${kinds[c.kind]} ${fmt(c.width)} W: ${bits.join('; ')}</li>`;
  };
  // Fillers: open space along the floor between cabinets and the corners
  const floor = cs.filter((c) => c.elevation < 6 && c.kind !== 'shelf' && !c.island);
  const pts = [0, ...floor.flatMap((c) => [c.offset, c.offset + c.width]), L].sort((a, b) => a - b);
  const gaps: string[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) if (pts[i + 1] - pts[i] > 0.25 && pts[i + 1] - pts[i] < 6) gaps.push(`${fmt(pts[i + 1] - pts[i])} filler at ${fmt(pts[i])} from the left`);
  // Blocking behind what hangs or stands tall
  const hung = cs.filter((c) => c.kind === 'wall' || c.kind === 'tall' || (c.kind === 'shelf'));
  const bands = merged(hung.map((c) => [c.offset, c.offset + c.width] as [number, number]));
  const blocking = bands.map(([a, b]) => {
    const over = hung.filter((c) => c.offset < b && c.offset + c.width > a);
    const lo = Math.min(...over.map((c) => c.elevation + (c.kind === 'tall' ? c.height - 8 : 0))), hi = Math.max(...over.map((c) => c.elevation + c.height));
    return `${fmt(a)} to ${fmt(b)} from the left, ${fmt(Math.max(0, lo))} to ${fmt(hi)} AFF`;
  });
  // Pulls: how many, and where on each kind of front
  const pulls = cs.map((c) => ({ c, spots: pullSpots(p, c, partsOf(p, c)) })).filter((x) => x.spots.length);
  // Power: cabinet lighting and appliances
  const power = cs.flatMap((c) => [
    ...(c.lighting ?? []).map((k) => `${c.name}: ${cabLightLabel[k]}`),
    ...c.rows.filter((r) => r.type === 'appliance' && r.appliance).map((r) => `${c.name}: ${r.appliance!.kind === 'tv' ? 'TV' : r.appliance!.kind} opening${r.appliance!.model ? ` (${esc(r.appliance!.model)})` : ''}: outlet per the appliance’s install sheet`),
  ]);
  // Field cuts: scribes, the toe kick to the floor, crown or filler to the ceiling
  const cuts = [
    ...cs.filter((c) => (c.scribeLeft ?? 0) > 0 || (c.scribeRight ?? 0) > 0).map((c) => `${c.name}: scribe the extended stile to the wall`),
    ...(floor.length ? ['Toe kick: scribe to the floor after the bases are level'] : []),
    ...cs.filter((c) => (c.kind === 'wall' || c.kind === 'tall') && ceiling - (c.elevation + c.height) <= 4 && ceiling - (c.elevation + c.height) > 0).map((c) => `${c.name}: crown or filler cut to the ceiling (${fmt(ceiling - c.elevation - c.height)} above the box)`),
  ];
  return `<h2>${esc(wallNames[wall])}: install</h2>
    <p class="small">${fmt(L)} corner to corner. Left edges from the left corner; heights AFF.</p>
    <ol>${cs.map(li).join('')}</ol>
    ${gaps.length ? `<h3>Fillers</h3><ul>${gaps.map((g) => `<li>${g}</li>`).join('')}</ul>` : ''}
    ${blocking.length ? `<h3>Blocking (or studs)</h3><ul>${blocking.map((b) => `<li>${b}</li>`).join('')}</ul>` : ''}
    ${pulls.length ? `<h3>Pulls & knobs</h3><ul>${pulls.map(({ c, spots }) => `<li>${esc(c.name)}: ${spots.length} ${spots[0].kind === 'knob' ? 'knob' : spots[0].kind === 'finger' ? 'finger grip' : 'pull'}${spots.length > 1 ? 's' : ''}, as drawn on the elevation</li>`).join('')}</ul>` : ''}
    ${power.length ? `<h3>Power</h3><ul>${power.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
    ${cuts.length ? `<h3>Cut to fit on site</h3><ul>${cuts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
}

export function shopSet(p: Project, s: DrawingSettings): Sheet[] {
  beginEdits(s.edits);
  beginMarks(s);
  try { return shopSheets(p, s); } finally { endEdits(); }
}
function shopSheets(p: Project, s: DrawingSettings): Sheet[] {
  const A = area(s.paper);
  const sheets: Sheet[] = [];
  const walls = wallsWithWork(p);
  // Details go right after the wall assemblies, so the section marks on them point somewhere near
  const placed = placeDetails(p, 'shop', 'S', walls.length + 1);
  walls.forEach((w, i) => {
    const elevFrame = { ...A, w: A.w * 0.7 };
    const e = inView(`shop-elev:${w}`, `${wallNames[w]} assembly`, () => wallElevation(p, w, elevFrame, 'shop', cutsOn(p, placed, w)));
    const notes = html({ x: A.x + A.w * 0.72, y: A.y, w: A.w * 0.28, h: A.h }, (i === 0 ? revTableHtml(s) : '') + installNotes(p, w), s.paper === 'tabloid' ? 0.11 : 0.095);
    sheets.push(sheet(p, s, `S${i + 1}`, `${wallNames[w]} assembly`, scaleName(e.scale), e.svg + notes));
  });
  sheets.push(...detailSheets(p, s, placed));
  const fs = s.paper === 'tabloid' ? 0.11 : 0.09;
  const ts = s.paper === 'tabloid' ? 0.095 : 0.075;
  const num = () => `S${sheets.length + 1}`;
  // The run overview: every cabinet's ID, family, sizes and differences, one sheet per wall
  const fams = cabinetFamilies(p);
  for (const w of walls) {
    const body = runScheduleHtml(p, w, fams);
    if (body) sheets.push(sheet(p, s, num(), `${wallNames[w]} cabinet schedule`, 'No scale', html({ x: A.x, y: A.y, w: A.w, h: A.h }, body, s.paper === 'tabloid' ? 0.16 : 0.12)));
  }
  // One cabinet group's full set: shop drawing, front elevation, parts & assembly, assembly
  const fullGroup = (same: Cabinet[], famNote = '') => {
    const c = same[0];
    // Named in order (a group of pilasters leads with the one it draws)
    const byName = [...same].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const names = byName.map((x) => x.name).join(', ');
    const parts = partsOf(p, c);
    const hasFrame = parts.some((x) => x.material === 'faceframe' && (x.role === 'stile' || x.role === 'rail'));
    const mvOnly = c.kind === 'mantel';
    const layoutProbe = sidePanelLayout(p, c, { x: 0, y: 0, w: 1, h: 1 });
    const label = (f: Frame, text: string) => `<text x="${f.x + f.w / 2}" y="${f.y + f.h + 0.05}" font-size="0.11" font-weight="700" text-anchor="middle">${esc(text)}</text>`;
    if (!layoutProbe) {
      // Pilasters, floating shelves, mantels: one sheet, as before
      const viewH = A.h * 0.56;
      const left: Frame = { x: A.x, y: A.y + 0.1, w: A.w * 0.4, h: viewH };
      const mid: Frame = { x: A.x + A.w * 0.4, y: A.y + 0.1, w: A.w * 0.34, h: viewH };
      const mv = mvOnly ? inView(`mantel:${c.id}`, `${c.name} mantel`, () => mantelViews(p, c, left, mid)) : null;
      const ff = hasFrame ? inView(`ff:${c.id}`, `${c.name} face frame`, () => faceFrameView(p, c, left)) : mv;
      const sec = c.kind === 'shelf' || c.kind === 'pilaster' || c.kind === 'mantel' ? null : inView(`sec:${c.id}`, `${c.name} section`, () => sideSection(p, c, mid));
      const labels = (ff ? label(left, `${mv ? 'MANTEL' : 'FACE FRAME'} (${scaleName(ff.scale)})`) : '') + (sec ? label(mid, `SECTION, FROM THE LEFT (${scaleName(sec.scale)})`) : '');
      // Short moulding lists go up in the wide space beside the drawing; long ones with the parts
      const mt = moldingsTable(p, c, same.length);
      // (A mantel's second view uses the middle of the sheet; there the mouldings go with the parts)
      const side = !mv && mt.rows > 0 && mt.rows <= 10;
      const diffList = pilasterDifferences(p, same);
      const diffs = diffList.length ? `<h3>Not all alike</h3><p class="small">Drawn and listed as ${esc(c.name)}; build the others the same, except:</p><ul>${diffList.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
      // On letter a pilaster's order of work doesn't fit beside the drawing: it goes under the parts instead
      const stepsBelow = s.paper === 'letter' && c.kind === 'pilaster';
      const info = mv ? html({ x: A.x + A.w * 0.76, y: A.y, w: A.w * 0.24, h: viewH }, (cabinetHeader(p, c, same) + famNote) + hardwareList(p, c), fs)
        : html({ x: A.x + A.w * 0.4, y: A.y, w: A.w * 0.6, h: viewH }, `<div style="display:flex;gap:1.5em"><div style="flex:1">${(cabinetHeader(p, c, same) + famNote) + hardwareList(p, c)}${c.kind === 'pilaster' && !stepsBelow ? `<h3>Order of work</h3><ol>${pilasterSteps(p, c).map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}${side ? '' : diffs}</div>${side ? `<div style="flex:1.6">${mt.html}${diffs}</div>` : ''}</div>`, ts);
      const steps = c.kind === 'mantel' ? mantelSteps(p, c) : stepsBelow ? pilasterSteps(p, c) : [];
      const pages = partsTablePages(p, c, same.length, A.w, ts, A.h - viewH - 0.25, A.h - 0.45, { noMolds: side, extra: steps.length ? `<h3>Order of work</h3><ol>${steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` : undefined, extraRows: steps.length + 2 });
      const table = html({ x: A.x, y: A.y + viewH + 0.25, w: A.w, h: A.h - viewH - 0.25 }, pages[0] + (pages.length > 1 ? `<p class="small">Parts continue on the next sheet.</p>` : ''), ts);
      const first = num();
      sheets.push(sheet(p, s, first, `${names} shop drawing`, ff ? scaleName(ff.scale) : 'As noted', (ff?.svg ?? '') + (sec?.svg ?? '') + labels + info + table));
      pages.slice(1).forEach((pg, i) => sheets.push(sheet(p, s, num(), `${names} parts (continued)`, 'No scale',
        html({ x: A.x, y: A.y, w: A.w, h: A.h }, `<h2>${esc(names)}: parts, continued (${i + 2} of ${pages.length})</h2>${pg}<p class="small">Drawings on ${first}.</p>`, ts))));
      return;
    }
    // Sheet 1: the views — face frame, section, and the side panel as it's machined
    const viewH = A.h * 0.64;
    const fFF: Frame = { x: A.x, y: A.y + 0.1, w: A.w * 0.38, h: viewH };
    const fSec: Frame = { x: A.x + A.w * 0.38, y: A.y + 0.1, w: A.w * 0.3, h: viewH };
    const fSide: Frame = { x: A.x + A.w * 0.68, y: A.y + 0.1, w: A.w * 0.32, h: viewH };
    const ff = hasFrame ? inView(`ff:${c.id}`, `${names} face frame`, () => faceFrameView(p, c, fFF)) : null;
    const sec = inView(`sec:${c.id}`, `${names} section`, () => sideSection(p, c, ff ? fSec : { ...fSec, x: A.x, w: A.w * 0.68 }));
    const lay = inView(`side:${c.id}`, `${names} side panel`, () => sidePanelLayout(p, c, fSide))!;
    const labels = (ff ? label(fFF, `FACE FRAME (${scaleName(ff.scale)})`) : '') + label(ff ? fSec : { ...fSec, x: A.x, w: A.w * 0.68 }, `SECTION, FROM THE LEFT (${scaleName(sec.scale)})`) + label(fSide, `LEFT SIDE, INSIDE FACE (${scaleName(lay.scale)})`);
    const lowY = A.y + viewH + 0.3, lowH = A.h - viewH - 0.3;
    const info = html({ x: A.x, y: lowY, w: A.w * 0.36, h: lowH }, (cabinetHeader(p, c, same) + famNote), fs);
    const sideNotes = html({ x: A.x + A.w * 0.37, y: lowY, w: A.w * 0.33, h: lowH }, `<h3>Side panel</h3><ul>${lay.notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`, fs);
    const hw = html({ x: A.x + A.w * 0.71, y: lowY, w: A.w * 0.29, h: lowH }, hardwareList(p, c) || '<h3>Hardware</h3><p>None on this one.</p>', fs);
    const sheetNo = num();
    sheets.push(sheet(p, s, sheetNo, `${names} shop drawing`, ff ? scaleName(ff.scale) : scaleName(sec.scale), (ff?.svg ?? '') + sec.svg + lay.svg + labels + info + sideNotes + hw));
    // The front elevation: every front sized, the edges dimensioned, how the fronts sit, and what isn't drawn
    const fEl: Frame = { x: A.x, y: A.y + 0.1, w: A.w * 0.62, h: A.h - 0.45 };
    const fe = inView(`front:${c.id}`, `${names} front elevation`, () => frontElevation(p, c, fEl));
    const sched = [...fe.fronts].sort((a, b) => a.x0 - b.x0 || b.y0 - a.y0);
    const feInfo = `<h2>${esc(names)}: front elevation</h2>`
      + `<p><b>Cabinet ${esc(names)}</b>${same.length > 1 ? ` (make ${same.length})` : ''} · ${s.rev ? `Revision ${s.rev}` : 'Original issue'}<br/>All dimensions in inches · Scale ${esc(scaleName(fe.scale))}; print at 100%</p>`
      + `<h3>How the fronts sit</h3><ul>${fe.notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
      + (sched.length ? `<h3>Fronts (left to right, top down)</h3><table class="parts"><thead><tr><th>Front</th><th>W</th><th>H</th></tr></thead><tbody>${sched.map((f) => `<tr><td>${esc(f.name)}</td><td>${esc(dimText(f.w))}</td><td>${esc(dimText(f.h))}</td></tr>`).join('')}</tbody></table>` : '')
      + `<p class="small">Section and side panel on ${sheetNo}.</p>`;
    sheets.push(sheet(p, s, num(), `${names} front elevation`, scaleName(fe.scale), fe.svg + label(fEl, `FRONT ELEVATION (${scaleName(fe.scale)})`) + html({ x: A.x + A.w * 0.64, y: A.y, w: A.w * 0.36, h: A.h }, feInfo, fs)));
    // Sheet 2: the parts, what's ordered, and the order of work
    const steps = assemblySteps(p, c, parts, lay.notes);
    // Short lists print larger
    const rowCount = partRows(parts).length;
    const tfs = rowCount <= 24 ? fs : ts;
    const pages = partsTablePages(p, c, same.length, A.w * 0.66, tfs, A.h - 0.45, A.h - 0.45);
    const table = html({ x: A.x, y: A.y, w: A.w * 0.66, h: A.h }, `<h2>${esc(names)}: parts${same.length > 1 ? ` (make ${same.length})` : ''}</h2>` + pages[0] + (pages.length > 1 ? `<p class="small">Parts continue on the next sheet.</p>` : ''), tfs);
    const work = html({ x: A.x + A.w * 0.68, y: A.y, w: A.w * 0.32, h: A.h }, `<h2>Order of work</h2><ol>${steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol><p class="small">Drawings on ${sheetNo}.</p>`, fs);
    sheets.push(sheet(p, s, num(), `${names} parts & assembly`, 'No scale', table + work));
    pages.slice(1).forEach((pg, i) => sheets.push(sheet(p, s, num(), `${names} parts (continued)`, 'No scale',
      html({ x: A.x, y: A.y, w: A.w * 0.66, h: A.h }, `<h2>${esc(names)}: parts, continued (${i + 2} of ${pages.length})</h2>${pg}`, tfs))));
    // The assembly view: the case pulled apart in 3D, every part ballooned with its parts-list number
    const av = assemblyView(p, c, { x: A.x, y: A.y + 0.2, w: A.w * 0.64, h: A.h - 0.3 });
    if (av.svg) {
      const key = `<h2>${esc(names)}: assembly</h2>${same.length > 1 ? `<p class="big">Make ${same.length}</p>` : ''}<p>Pulled apart to show every part; the red numbers are the parts list numbers (and the labels: ${esc(c.name)}-1, -2…). Sides out, top up, back behind, the face frame and doors in front.</p>
        <table class="parts"><thead><tr><th>#</th><th>Part</th><th>Qty</th></tr></thead><tbody>${av.legend.map((l) => `<tr><td><b>${l.n}</b></td><td>${esc(l.name)}</td><td>${l.qty}</td></tr>`).join('')}</tbody></table>
        <h3>Order of work</h3><ol>${steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`;
      sheets.push(sheet(p, s, num(), `${names} assembly`, 'No scale', av.svg + html({ x: A.x + A.w * 0.66, y: A.y, w: A.w * 0.34, h: A.h }, key, ts)));
    }
  };
  const groups = shopGroups(p);
  if (s.shopLayout === 'cabinet') groups.forEach((g) => fullGroup(g));
  else {
    // Families (owner, 2026-12-28): the typical build gets the full set; each other size of the same
    // construction gets one sheet with its own drawings and only the parts that differ; a mirror image
    // goes on its partner's sheet. Anything built differently is a family of its own.
    const done = new Set<Cabinet[]>();
    for (const g of groups) {
      if (done.has(g)) continue;
      const f = familyOf(fams, g[0].id);
      if (!f || f.family.variants.length < 2 || g[0].kind === 'pilaster' || !sidePanelLayout(p, g[0], { x: 0, y: 0, w: 1, h: 1 })) { fullGroup(g); done.add(g); continue; }
      const fg = groups.filter((x) => !done.has(x) && familyOf(fams, x[0].id)?.family === f.family);
      fg.forEach((x) => done.add(x));
      const typ = new Set(f.family.typical.ids);
      const lead = fg.find((x) => x.some((c) => typ.has(c.id))) ?? fg[0];
      const drawn: { g: Cabinet[]; mirrors: Cabinet[][] }[] = [];
      for (const x of fg) {
        if (x === lead) continue;
        const v = familyOf(fams, x[0].id)!.variant;
        const partner = drawn.find((d) => v.mirrorOf?.some((n) => d.g.some((c) => c.name === n)));
        if (partner) partner.mirrors.push(x); else drawn.push({ g: x, mirrors: [] });
      }
      const start = sheets.length;
      fullGroup(lead, `<div class="fam"><b>Family ${esc(f.family.key)}: typical build.</b> %%FAMVARIANTS%%</div>`);
      const leadNo = sheets[start].number, leadEnd = sheets[sheets.length - 1].number;
      const refs: string[] = [];
      for (const d of drawn) {
        const no = num();
        variantSheet(p, s, sheets, A, fs, ts, f.family, lead, d.g, d.mirrors, leadNo === leadEnd ? leadNo : `${leadNo}–${leadEnd}`);
        refs.push(`${[d.g, ...d.mirrors].map((x) => x.map((c) => c.name).join(', ')).join(' and ')} on ${no}`);
      }
      sheets[start] = { ...sheets[start], svg: sheets[start].svg.replace('%%FAMVARIANTS%%', esc(`The other sizes of it, with their differences: ${refs.join('; ')}.`)) };
    }
  }
  if (cofferOf(p).on) {
    const top = A.h * 0.58;
    const rcp = inView('shop-rcp', 'Ceiling plan', () => ceilingPlan(p, { x: A.x, y: A.y, w: A.w * 0.6, h: top }, { lights: s.rcpLights ?? true, centers: !!s.rcpCenters }));
    const sec = inView('beam', 'Beam section', () => beamSection(p, { x: A.x + A.w * 0.6, y: A.y, w: A.w * 0.4, h: top }));
    const cfs = s.paper === 'tabloid' ? 0.09 : 0.07;
    const rows: TRow[] = partRows(cofferParts(p)).map(({ part, qty }) => ({ html: `<tr><td>${qty}</td><td>${esc(part.name)}</td><td>${fmt(part.length)}</td><td>${fmt(part.width)}</td><td>${fmt(part.thickness)}</td><td>${esc(part.species ?? '')}</td><td>${esc(part.note ?? '')}</td></tr>`, text: ['', part.name, '', '', '', part.species ?? '', part.note ?? ''] }));
    const pages = pageTable('<tr><th>Qty</th><th>Part</th><th>Length</th><th>Width</th><th>Thick</th><th>Stock</th><th>Notes</th></tr>', rows, A.w, cfs, A.h - top - 0.2, A.h - 0.45);
    const first = `S${sheets.length + 1}`;
    const table = html({ x: A.x, y: A.y + top + 0.2, w: A.w, h: A.h - top - 0.2 }, pages[0] + (pages.length > 1 ? '<p class="small">Parts continue on the next sheet.</p>' : ''), cfs);
    sheets.push(sheet(p, s, first, 'Coffered ceiling', `${scaleName(rcp.scale)}; section ${scaleName(sec.scale)}`, rcp.svg + sec.svg + table));
    pages.slice(1).forEach((pg, i) => sheets.push(sheet(p, s, `S${sheets.length + 1}`, 'Coffered ceiling parts (continued)', 'No scale',
      html({ x: A.x, y: A.y, w: A.w, h: A.h }, `<h2>Coffered ceiling: parts, continued (${i + 2} of ${pages.length})</h2>${pg}<p class="small">Plan and section on ${first}.</p>`, cfs))));
    // For the electrician: where each light goes, dimensioned to its center from the walls
    if (s.rcpLights ?? true) {
      const spots = canSpots(p);
      if (spots.length) {
        const lp = inView('elec-rcp', 'Lighting plan', () => ceilingPlan(p, { x: A.x, y: A.y, w: A.w * 0.68, h: A.h }, { lights: true, lightDims: true }));
        const c = cofferOf(p);
        const note = `<h2>Lighting plan: for the electrician</h2>
<p class="big">${spots.length} recessed light${spots.length > 1 ? 's' : ''}, one centered in each coffer</p>
<ul>
<li>Dimensions are to the center of each light, from the finished wall faces (left wall along the bottom, back wall down the right). Coffer sizes in each bay are the clear openings between the beam faces.</li>
<li>Ceiling ${fmt(p.room.height)} above the finished floor. The beams drop ${fmt(c.drop)} and are ${fmt(c.beamWidth)} wide${c.perimeter ? ', with a fascia around the room' : ''}; the lights go in the flat ceiling inside each coffer.</li>
<li>The beams are built on ${fmt(c.nailer)} nailers fastened to the ceiling framing along the beam lines shown: keep cans, boxes and wire runs clear of the beam lines, and have the wiring roughed in before the beams go up.</li>
<li>Fixture type, size, trim, color temperature and switching by the electrician with the owner.</li>
</ul>
<table class="parts"><thead><tr><th>Light</th><th>From left wall</th><th>From back wall</th></tr></thead><tbody>${[...spots].sort((a2, b2) => a2.z - b2.z || a2.x - b2.x).map((q, i) => `<tr><td>${i + 1}</td><td>${fmt(Math.round(q.x * 16) / 16)}</td><td>${fmt(Math.round(q.z * 16) / 16)}</td></tr>`).join('')}</tbody></table>`;
        sheets.push(sheet(p, s, `S${sheets.length + 1}`, 'Lighting plan (electrician)', scaleName(lp.scale), lp.svg + html({ x: A.x + A.w * 0.7, y: A.y, w: A.w * 0.3, h: A.h }, note, s.paper === 'tabloid' ? 0.1 : 0.08)));
      }
    }
  }
  for (const t of furnitureOf(p)) {
    const v = tableSheetViews(t, A, 0.62);
    const rows = tableParts(t).map((x) => `<tr><td>${x.qty}</td><td>${esc(x.name)}</td><td>${fmt(x.length)}</td><td>${fmt(x.width)}</td><td>${fmt(x.thick)}</td><td>${esc(x.note ?? '')}</td></tr>`).join('');
    const info = `<h2>${esc(t.name)}</h2><p>${esc(t.species)}, ${esc(tableFinishLabel[t.finish].toLowerCase())}. ${fmt(t.length)} L × ${fmt(t.width)} W × ${fmt(t.height)} H.</p>`
      + `<h3>Cut list (finished sizes)</h3><table class="parts"><thead><tr><th>Qty</th><th>Part</th><th>Length</th><th>Width</th><th>Thick</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table>`
      + `<h3>Notes</h3><ul>${tableChecks(t).map((c) => `<li>${esc(c)}</li>`).join('')}${t.notes ? `<li>${esc(t.notes)}</li>` : ''}<li><b>Joinery, Domino settings and every part drawn: “${esc(t.name)} - engineering set”</b>, saved beside these drawings (or Furniture, ${esc(t.name)}, Engineering set).</li></ul>`;
    sheets.push(sheet(p, s, `S${sheets.length + 1}`, `${t.name} shop drawing`, `${scaleName(v.scale)}; section ${scaleName(v.secScale)}`, v.svg + html({ x: A.x + A.w * 0.64, y: A.y, w: A.w * 0.36, h: A.h }, info, s.paper === 'tabloid' ? 0.095 : 0.075)));
  }
  for (const pc of piecesOf(p)) {
    const v = pieceSheetViews(pc, A, 0.62);
    const rows = pc.parts.filter((x) => x.qty > 0).map((x) => `<tr><td>${x.qty}</td><td>${esc(x.name)}</td><td>${fmt(x.length)}</td><td>${fmt(x.width)}</td><td>${fmt(x.thick)}</td><td>${esc(x.note ?? '')}</td></tr>`).join('');
    const info = `<h2>${esc(pc.name)}</h2><p>${esc(pc.size)}. ${esc(pc.scope.replace(/^[^:]*:\s*/, ''))}</p>`
      + `<h3>Cut list (finished sizes)</h3><table class="parts"><thead><tr><th>Qty</th><th>Part</th><th>Length</th><th>Width</th><th>Thick</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table>`
      + `<h3>Notes</h3><ul>${pc.checks.map((c) => `<li>${esc(c)}</li>`).join('')}${pc.notes ? `<li>${esc(pc.notes)}</li>` : ''}</ul>`;
    sheets.push(sheet(p, s, `S${sheets.length + 1}`, `${pc.name} shop drawing`, scaleName(v.scale), v.svg + html({ x: A.x + A.w * 0.64, y: A.y, w: A.w * 0.36, h: A.h }, info, s.paper === 'tabloid' ? 0.095 : 0.075)));
  }
  // Every moulding profile full size, custom ones drawn from their samples, so they can be milled or matched
  const profs = [...profileItems(p), ...crownBuildItems(p)];
  if (profs.length) sheets.push(sheet(p, s, `S${sheets.length + 1}`, 'Moulding profiles and crown build-up', 'As noted', profileViews(profs, A)));
  const elec = electricianHtml(p);
  if (elec) sheets.push(sheet(p, s, `S${sheets.length + 1}`, 'Cabinet lighting & electrical', 'No scale', html({ x: A.x, y: A.y, w: A.w, h: A.h }, elec, s.paper === 'tabloid' ? 0.11 : 0.09)));
  return sheets;
}

/** Styles for the HTML parts of a sheet (inside foreignObject). Sizes are in sheet inches. */
export const sheetCss = drawingCss + `
.dwg .fo{font-family:"Helvetica Neue",Arial,sans-serif;color:#111;line-height:1.3;height:100%;overflow:hidden}
.dwg .fo h1{font-size:2.1em;margin:0 0 .3em}
.dwg .fo h2{font-size:1.25em;margin:.8em 0 .3em}
.dwg .fo h3{font-size:1.05em;margin:.7em 0 .25em}
.dwg .fo p{margin:.2em 0 .5em}
.dwg .fo .big{font-size:1.4em;font-weight:700}
.dwg .fo .small{font-size:.85em;color:#444}
.dwg .fo ol,.dwg .fo ul{margin:.2em 0 .5em;padding-left:1.9em}
.dwg .fo table{border-collapse:collapse;width:100%}
.dwg .fo td,.dwg .fo th{border:.6px solid #999;padding:.15em .35em;text-align:left;vertical-align:top}
.dwg .fo th{background:#efede8}
.dwg .fo table.idx td{border:0;padding:.1em .6em .1em 0}
.dwg .fo table.parts td:nth-child(1),.dwg .fo table.parts td:nth-child(2),.dwg .fo table.parts td:nth-child(3),.dwg .fo table.parts td:nth-child(4),.dwg .fo table.parts td:nth-child(5),.dwg .fo table.parts td:nth-child(6){white-space:nowrap}
.dwg .fo table.molds td:nth-child(5),.dwg .fo table.molds td:nth-child(6){white-space:normal}
.dwg .fo table.sched td:nth-child(3){white-space:normal}
.dwg .fo table.revs{border-collapse:collapse;width:100%;margin:.2em 0}.dwg .fo table.revs td{border:1px solid #bbb;padding:.15em .35em;vertical-align:top}.dwg .fo table.revs td.rv{color:#c0392b;font-weight:700;text-align:center;width:1.6em}
.dwg .fo .x{font-weight:800;text-decoration:underline}
.dwg .fo .tag{font-weight:800;border:1.5px solid #111;padding:0 .25em;white-space:nowrap}
.dwg .fo table.runsched td.n{text-align:right;white-space:nowrap}
.dwg .fo table.runsched td.x{font-size:1.1em}
.dwg .fo .fam{border:1.5px solid #111;padding:.3em .5em;margin:.4em 0}
.dwg .fo .approve{border:1px solid #111;padding:.4em .7em;margin-top:1em}
`;

/** A whole set as one printable HTML document, one sheet per page. */
export function setDocument(title: string, sheets: Sheet[], paper: Paper): string {
  const P = papers[paper];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:${P.w}in ${P.h}in;margin:0}
html,body{margin:0;padding:0;background:#888}
.page{width:${P.w}in;height:${P.h}in;margin:.3in auto;background:#fff;box-shadow:0 2px 12px rgba(0,0,0,.3);overflow:hidden;page-break-after:always;break-after:page}
@media print{html,body{background:#fff}.page{margin:0;box-shadow:none}}
${sheetCss}
</style></head><body>${sheets.map((s) => `<div class="page">${s.svg}</div>`).join('')}</body></html>`;
}

/** For the shop packet: the sheet frame, the drawing area, HTML in a frame. */
export { sheet as packetSheet, area as sheetArea, html as sheetHtml, esc as sheetEsc, pageTable, type TRow };
