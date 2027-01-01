// House floor plans (CS-678, phase 2): one level drawn to scale as SVG in paper inches. The existing
// plan shows walls to stay and, dashed, what comes out; the proposed plan shows walls to stay in grey
// and new work solid. Every size comes from the house model; nothing is measured here.
import { axes, ftIn, len, openingEnds, wallPieces, type HouseLevel, type HouseOpening, type HouseWall, type Pt, type WallStatus } from '../model/house';

export type PlanMode = 'existing' | 'proposed';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n3 = (v: number) => Math.round(v * 1000) / 1000;

/** What a status looks like in each plan, or null when it isn't drawn. */
function look(mode: PlanMode, st: WallStatus): 'keep' | 'gone' | 'new' | null {
  if (mode === 'existing') return st === 'new' ? null : st === 'remove' ? 'gone' : 'keep';
  return st === 'remove' ? null : st === 'new' ? 'new' : 'keep';
}

export interface PlanFrame { x: number; y: number; w: number; h: number }

/**
 * The level drawn at `perFoot` paper inches to the foot, centred in the frame on the given extent
 * of the plan (plan inches), with y up.
 */
export function housePlanSvg(level: HouseLevel, mode: PlanMode, frame: PlanFrame, perFoot: number, ext: { x0: number; y0: number; x1: number; y1: number }): string {
  const k = perFoot / 12;
  const ox = frame.x + (frame.w - (ext.x1 - ext.x0) * k) / 2 - ext.x0 * k;
  const oy = frame.y + (frame.h + (ext.y1 - ext.y0) * k) / 2 + ext.y0 * k;
  const X = (p: Pt) => `${n3(ox + p[0] * k)},${n3(oy - p[1] * k)}`;
  const P = (p: Pt): [number, number] => [n3(ox + p[0] * k), n3(oy - p[1] * k)];
  const out: string[] = [];
  const poly = (pts: Pt[], attrs: string) => out.push(`<polygon points="${pts.map(X).join(' ')}" ${attrs}/>`);
  const line = (a: Pt, b: Pt, attrs: string) => { const [x1, y1] = P(a), [x2, y2] = P(b); out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${attrs}/>`); };
  const text = (p: Pt, s: string, size: number, attrs = '') => { const [x, y] = P(p); out.push(`<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" ${attrs}>${esc(s)}</text>`); };

  const walls = new Map(level.walls.map((w) => [w.id, w]));
  const shown = level.walls.map((w) => ({ w, lk: look(mode, w.status) })).filter((x) => x.lk);
  // Openings cut only the walls they belong to; an opening being removed still cuts the existing plan
  const cutsFor = (w: HouseWall) => level.openings.filter((o) => o.wall === w.id && look(mode, o.status) && !(mode === 'proposed' && o.status === 'remove'));
  // Walls: outlines first, then fills over them, so joins between pieces of the same look close up
  const fill = { keep: mode === 'existing' ? '#cfcfcf' : '#e2e2e2', new: '#1a1a1a' } as const;
  for (const lk of ['keep', 'new'] as const) {
    const pieces = shown.filter((x) => x.lk === lk).flatMap(({ w }) => wallPieces(w, cutsFor(w)).map((pc) => ({ w, pc })));
    for (const { w, pc } of pieces) poly(pc, `fill="none" stroke="#000" stroke-width="${w.exterior ? 0.028 : 0.02}"`);
    for (const { pc } of pieces) poly(pc, `fill="${fill[lk]}" stroke="none"`);
  }
  // Walls coming out: dashed outline only
  for (const { w } of shown.filter((x) => x.lk === 'gone')) for (const pc of wallPieces(w, cutsFor(w))) poly(pc, 'fill="#fff" stroke="#000" stroke-width="0.012" stroke-dasharray="0.06 0.04"');

  // Openings
  for (const o of level.openings) {
    const lk = look(mode, o.status), w = walls.get(o.wall);
    if (!lk || !w) continue;
    // In the proposed plan an opening being removed is walled in: drawn as new wall
    const dash = lk === 'gone' ? ' stroke-dasharray="0.05 0.035"' : '';
    drawOpening(o, w, dash);
  }

  function drawOpening(o: HouseOpening, w: HouseWall, dash: string) {
    const { p0, p1, u, n } = openingEnds(w, o);
    const h = w.t / 2, side = o.swing === 'right' ? -1 : 1;
    const thin = `stroke="#000" stroke-width="0.008" fill="none"${dash}`, leafA = `stroke="#000" stroke-width="0.014" fill="none"${dash}`;
    const off = (p: Pt, s: number): Pt => [p[0] + n[0] * s, p[1] + n[1] * s];
    const arc = (hinge: Pt, from: Pt, to: Pt, r: number, sweepCw: boolean) => {
      const [x1, y1] = P(from), [x2, y2] = P(to);
      out.push(`<path d="M${x1},${y1} A${n3(r * k)},${n3(r * k)} 0 0 ${sweepCw ? 1 : 0} ${x2},${y2}" ${thin}/>`);
      void hinge;
    };
    // Jamb lines across the wall at both sides
    if (o.kind !== 'window') { line(off(p0, h), off(p0, -h), thin); line(off(p1, h), off(p1, -h), thin); }
    const leaf = (hinge: Pt, other: Pt, width: number) => {
      const face = off(hinge, side * h), tip: Pt = [face[0] + n[0] * side * width, face[1] + n[1] * side * width];
      line(face, tip, leafA);
      // Screen y is flipped, so the sense of the sweep is too
      const cross = (other[0] - hinge[0]) * n[1] * side - (other[1] - hinge[1]) * n[0] * side;
      arc(hinge, tip, off(other, side * h), width, cross > 0);
    };
    if (o.kind === 'door' || o.kind === 'glassDoor') {
      const [hp, op] = o.hinge === 'b' ? [p1, p0] : [p0, p1];
      leaf(hp, op, o.width);
    } else if (o.kind === 'double') {
      const mid: Pt = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      leaf(p0, mid, o.width / 2); leaf(p1, mid, o.width / 2);
    } else if (o.kind === 'pocket') {
      line(off(p0, 0), [p0[0] - u[0] * o.width, p0[1] - u[1] * o.width], `stroke="#000" stroke-width="0.012" stroke-dasharray="0.04 0.03" fill="none"`);
    } else if (o.kind === 'bypass') {
      line(off(p0, h * 0.35), off([p0[0] + u[0] * o.width * 0.55, p0[1] + u[1] * o.width * 0.55], h * 0.35), leafA);
      line(off([p0[0] + u[0] * o.width * 0.45, p0[1] + u[1] * o.width * 0.45], -h * 0.35), off(p1, -h * 0.35), leafA);
    } else if (o.kind === 'window') {
      for (const s of [h, 0, -h]) line(off(p0, s), off(p1, s), `stroke="#000" stroke-width="${s === 0 ? 0.008 : 0.012}"${dash}`);
      line(off(p0, h), off(p0, -h), thin); line(off(p1, h), off(p1, -h), thin);
    }
    // A cased opening is drawn as the opening alone, with its jambs
  }

  // Fixtures
  for (const f of level.fixtures) {
    const lk = look(mode, f.status);
    if (!lk) continue;
    const a = ((f.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const T = (x: number, y: number): Pt => [f.at[0] + x * c - y * s, f.at[1] + x * s + y * c];
    const st = `stroke="#000" stroke-width="${lk === 'new' ? 0.014 : 0.009}" fill="none"${lk === 'gone' ? ' stroke-dasharray="0.05 0.035"' : ''}`;
    const rect = (x: number, y: number, w: number, d: number) => poly([T(x, y), T(x + w, y), T(x + w, y + d), T(x, y + d)], st);
    const ell = (cx: number, cy: number, rx: number, ry: number, steps = 24) => poly(Array.from({ length: steps }, (_, i) => { const t = (i / steps) * Math.PI * 2; return T(cx + rx * Math.cos(t), cy + ry * Math.sin(t)); }), st);
    const { w, d } = f;
    if (f.kind === 'toilet') { rect(w * 0.1, 0, w * 0.8, d * 0.3); ell(w / 2, d * 0.3 + (d * 0.7) / 2, w * 0.38, (d * 0.7) / 2); }
    else if (f.kind === 'sink') { rect(0, 0, w, d); ell(w / 2, d * 0.55, w * 0.32, d * 0.3); }
    else if (f.kind === 'cornerSink') { poly([T(0, 0), T(w, 0), T(0, d)], st); ell(w * 0.3, d * 0.3, w * 0.18, d * 0.18); }
    else if (f.kind === 'vanity') {
      rect(0, 0, w, d);
      const sinks = Math.max(1, Math.round(Number(f.label?.match(/(\d) sink/)?.[1] ?? 1)));
      for (let i = 0; i < sinks; i++) ell((w * (i + 0.5)) / sinks, d * 0.5, Math.min(9, w / sinks * 0.3), d * 0.28);
    } else if (f.kind === 'tub') { rect(0, 0, w, d); const r = Math.min(w, d) * 0.12; poly([T(r, r), T(w - r, r), T(w - r, d - r), T(r, d - r)], st); ell(w - r - 3, d / 2, 1.2, 1.2, 10); }
    else if (f.kind === 'shower') { rect(0, 0, w, d); ell(w / 2, d / 2, 1.5, 1.5, 10); line(T(0, 0), T(w, d), `${st.replace('fill="none"', '')} stroke-opacity="0.35"`); line(T(w, 0), T(0, d), `${st.replace('fill="none"', '')} stroke-opacity="0.35"`); }
    else if (f.kind === 'glass') { line(T(0, 0), T(w, 0), st.replace(/stroke-width="[\d.]+"/, 'stroke-width="0.006"')); line(T(0, d), T(w, d), st.replace(/stroke-width="[\d.]+"/, 'stroke-width="0.006"')); }
    else if (f.kind === 'washer' || f.kind === 'dryer') { rect(0, 0, w, d); text(T(w / 2, d / 2 - 1.5), f.kind === 'washer' ? 'W' : 'D', 0.07); }
    else if (f.kind === 'shelf') { rect(0, 0, w, d); }
    else if (f.kind === 'rod') { line(T(0, d / 2), T(w, d / 2), st.replace('stroke-width', 'stroke-dasharray="0.08 0.03" stroke-width')); }
    if (f.label && f.kind !== 'vanity') { /* labels go with room names */ }
  }

  // Room names
  for (const r of level.rooms) {
    if (r.status && !look(mode, r.status)) continue;
    const lines = r.name.split('\n');
    lines.forEach((t, i) => text([r.at[0], r.at[1] - (i * 0.13) / k], t, i === 0 ? 0.1 : 0.075, i === 0 ? 'font-weight="700"' : ''));
  }
  for (const nt of level.notes ?? []) text(nt.at, nt.text, nt.size ?? 0.065, 'font-style="italic"');

  // Dimensions: a line off the plan, ticks at both ends, the size in feet and inches above it
  for (const dm of level.dims) {
    if (dm.status && !look(mode, dm.status)) continue;
    const w = { a: dm.a, b: dm.b } as HouseWall;
    const d: Pt = [dm.b[0] - dm.a[0], dm.b[1] - dm.a[1]], L = len(d);
    if (L < 1) continue;
    const { u, n } = axes({ ...w, id: '', t: 0, status: 'existing' });
    const A: Pt = [dm.a[0] + n[0] * dm.off, dm.a[1] + n[1] * dm.off], B: Pt = [dm.b[0] + n[0] * dm.off, dm.b[1] + n[1] * dm.off];
    const ds = 'stroke="#000" stroke-width="0.007"';
    line(A, B, ds);
    // Extension lines from the plan to just past the dimension line
    const past = (0.06 / k) * Math.sign(dm.off || 1);
    line([dm.a[0] + n[0] * Math.sign(dm.off) * (0.04 / k), dm.a[1] + n[1] * Math.sign(dm.off) * (0.04 / k)], [A[0] + n[0] * past, A[1] + n[1] * past], ds);
    line([dm.b[0] + n[0] * Math.sign(dm.off) * (0.04 / k), dm.b[1] + n[1] * Math.sign(dm.off) * (0.04 / k)], [B[0] + n[0] * past, B[1] + n[1] * past], ds);
    const tk = 0.045 / k;
    for (const p of [A, B]) line([p[0] - (u[0] + n[0]) * tk / 2, p[1] - (u[1] + n[1]) * tk / 2], [p[0] + (u[0] + n[0]) * tk / 2, p[1] + (u[1] + n[1]) * tk / 2], 'stroke="#000" stroke-width="0.014"');
    const mid: Pt = [(A[0] + B[0]) / 2 + n[0] * (0.035 / k), (A[1] + B[1]) / 2 + n[1] * (0.035 / k)];
    const [mx, my] = P(mid);
    let ang = (-Math.atan2(u[1], u[0]) * 180) / Math.PI;
    if (ang > 90 || ang < -90) ang += 180;
    const label = dm.text ?? ftIn(L);
    out.push(`<text x="${mx}" y="${my}" font-size="0.075" text-anchor="middle" transform="rotate(${n3(ang)} ${mx} ${my})"${dm.source === 'assumed' ? ' font-style="italic"' : ''}>${esc(label)}</text>`);
  }
  return out.join('');
}

export interface SheetInfo {
  title: string;
  project: string;
  address?: string;
  drawnBy?: string;
  date: string;
  sheet: string;
  status: string;
  notes: string[];
}

/** An 11 x 17 landscape sheet: the plan at 1/4" = 1'-0" on the left, legend, notes and title block on the right. */
export function housePlanSheet(level: HouseLevel, mode: PlanMode, info: SheetInfo, ext: { x0: number; y0: number; x1: number; y1: number }): string {
  const W = 17, H = 11, m = 0.4, col = 12.9;
  const o: string[] = [];
  const t = (x: number, y: number, s: string, size: number, a = '') => o.push(`<text x="${n3(x)}" y="${n3(y)}" font-size="${size}" ${a}>${esc(s)}</text>`);
  o.push(`<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="#000" stroke-width="0.02"/>`);
  o.push(`<line x1="${col}" y1="${m}" x2="${col}" y2="${H - m}" stroke="#000" stroke-width="0.015"/>`);
  o.push(housePlanSvg(level, mode, { x: m + 0.2, y: m + 0.35, w: col - m - 0.4, h: H - 2 * m - 0.8 }, 0.25, ext));
  t(m + 0.25, H - m - 0.3, `${mode === 'existing' ? 'EXISTING AND DEMOLITION PLAN' : 'PROPOSED PLAN'}`, 0.16, 'font-weight="700"');
  t(m + 0.25, H - m - 0.13, 'SCALE: 1/4" = 1\'-0"', 0.09);
  // North-free scale bar: 0 to 8 feet
  const sx = m + 3.2, sy = H - m - 0.2;
  for (let i = 0; i < 4; i++) o.push(`<rect x="${n3(sx + i * 0.5)}" y="${sy}" width="0.5" height="0.06" fill="${i % 2 ? '#fff' : '#000'}" stroke="#000" stroke-width="0.008"/>`);
  [0, 4, 8].forEach((f, i) => t(sx + i * 1 - 0.03, sy - 0.04, `${f}'`, 0.07));
  // Legend
  let y = m + 0.35, x = col + 0.2;
  t(x, y, 'LEGEND', 0.11, 'font-weight="700"'); y += 0.22;
  const sw = (fill: string, dash: string, label: string) => {
    o.push(`<rect x="${x}" y="${n3(y - 0.1)}" width="0.55" height="0.12" fill="${fill}" stroke="#000" stroke-width="${dash ? 0.01 : 0.018}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`);
    t(x + 0.7, y, label, 0.085); y += 0.22;
  };
  if (mode === 'existing') { sw('#cfcfcf', '', 'Existing wall to remain'); sw('#fff', '0.06 0.04', 'Existing wall, door or fixture to be removed'); }
  else { sw('#e2e2e2', '', 'Existing wall to remain'); sw('#1a1a1a', '', 'New wall: 2x4 studs at 16" o.c., 1/2" gypsum board each side'); }
  y += 0.1;
  t(x, y, 'GENERAL NOTES', 0.11, 'font-weight="700"'); y += 0.2;
  const wrap = (s: string, n: number) => { const out: string[] = []; let cur = ''; for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) out.push(cur); return out; };
  info.notes.forEach((nt, i) => {
    wrap(nt, 60).forEach((ln, j) => { t(x + (j ? 0.22 : 0), y, j ? ln : `${i + 1}.  ${ln}`, 0.08); y += 0.135; });
    y += 0.05;
  });
  // Title block
  const tb = H - m - 2.3;
  o.push(`<line x1="${col}" y1="${tb}" x2="${W - m}" y2="${tb}" stroke="#000" stroke-width="0.015"/>`);
  let ty = tb + 0.28;
  t(x, ty, info.project, 0.14, 'font-weight="700"'); ty += 0.2;
  if (info.address) { t(x, ty, info.address, 0.09); ty += 0.18; }
  t(x, ty, info.title, 0.11); ty += 0.3;
  t(x, ty, `Status: ${info.status}`, 0.085, 'font-weight="700"'); ty += 0.18;
  t(x, ty, `Date: ${info.date}`, 0.085); ty += 0.16;
  if (info.drawnBy) { t(x, ty, `Drawn by: ${info.drawnBy}`, 0.085); ty += 0.16; }
  t(x, ty, 'Scale: 1/4" = 1\'-0" on 11 x 17', 0.085);
  t(W - m - 0.2, H - m - 0.2, info.sheet, 0.32, 'text-anchor="end" font-weight="700"');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}in" height="${H}in" viewBox="0 0 ${W} ${H}" font-family="Helvetica, Arial, sans-serif">${o.join('')}</svg>`;
}
