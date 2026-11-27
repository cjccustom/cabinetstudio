// Drawing QA: reads the finished sheets (true-scale SVG in paper inches, exactly what prints) and
// reports, sheet by sheet, what would print wrong.
//   block: something is off the printable area (outside the sheet border), a view isn't drawn at the
//          scale its title block states, or the scale bar doesn't measure what it says.
//   warn:  dimension figures over each other, drawing running into the title block, a run of
//          dimensions with no overall, or a sheet whose views are at different scales under one.
//   info:  dimension text typed over the model's (custom), and edits to dimensions no longer drawn.
// Text sizes are estimated from the font size and character count (the sheet font's average width),
// so near-misses are left alone: only clear overlaps are reported.
import { scaleName, type DrawingEdits } from './draw';
import { papers, type Paper, type Sheet } from './sheets';

export type QaLevel = 'block' | 'warn' | 'info';
export interface QaFinding { sheet: string; level: QaLevel; kind: 'outside' | 'scale' | 'overlap' | 'titleblock' | 'overall' | 'custom' | 'orphan'; message: string; x?: number; y?: number }

const M = 0.4;
const tbH = (paper: Paper) => (paper === 'tabloid' ? 0.85 : 0.72);
const num = (s: string | undefined) => (s == null ? NaN : parseFloat(s));
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
interface Box { x0: number; y0: number; x1: number; y1: number }
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const area = (a: Box) => (a.x1 - a.x0) * (a.y1 - a.y0);
const unescape = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/**
 * Walk a sheet's SVG in order: each text (with its box on paper, rotated text turned) and each shape's
 * box, cut to any clip path it's drawn inside (a detail drawn large and clipped to its frame prints only
 * inside the frame). Hit targets, view areas, defs and HTML laid out by the browser (tables, notes) are
 * left out: their positions aren't paper inches.
 */
export function walkSheet(svg: string): { texts: { cls: string; text: string; box: Box; x: number; y: number }[]; shapes: Box[] } {
  const plain = svg.replace(/<foreignObject[\s\S]*?<\/foreignObject>/g, '').replace(/<image\b[^>]*>/g, '');
  // Clip rectangles by id
  const clips = new Map<string, Box>();
  for (const m of plain.matchAll(/<clipPath\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/clipPath>/g)) {
    const r = /<rect\b([^>]*)\/?>/.exec(m[2]);
    if (r) { const x = num(attr(r[1], 'x')), y = num(attr(r[1], 'y')), w = num(attr(r[1], 'width')), h = num(attr(r[1], 'height')); if ([x, y, w, h].every(Number.isFinite)) clips.set(m[1], { x0: x, y0: y, x1: x + w, y1: y + h }); }
  }
  const body = plain.replace(/<defs>[\s\S]*?<\/defs>/g, '').replace(/<clipPath\b[\s\S]*?<\/clipPath>/g, '');
  const texts: ReturnType<typeof walkSheet>['texts'] = [];
  const shapes: Box[] = [];
  const stack: (Box | null)[] = [];
  const cut = (b: Box): Box | null => {
    let out: Box | null = b;
    for (const c of stack) if (c && out) { const x0 = Math.max(out.x0, c.x0), y0 = Math.max(out.y0, c.y0), x1 = Math.min(out.x1, c.x1), y1 = Math.min(out.y1, c.y1); out = x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null; }
    return out;
  };
  const re = /<(\/?)(g|text|rect|line|circle|polygon)\b([^>]*?)(\/?)>([^<]*(?:<tspan[^>]*>[^<]*<\/tspan>[^<]*)*)/g;
  for (const m of body.matchAll(re)) {
    const [, close, kind, tag, self, after] = m;
    if (kind === 'g') {
      if (close) stack.pop();
      else if (!self) { const id = /url\(#([^)]+)\)/.exec(attr(tag, 'clip-path') ?? '')?.[1]; stack.push(id ? clips.get(id) ?? null : null); }
      continue;
    }
    if (close) continue;
    const cls = attr(tag, 'class') ?? '';
    if (kind === 'text') {
      const x = num(attr(tag, 'x')), y = num(attr(tag, 'y')), size = num(attr(tag, 'font-size')) || 0.1;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const text = unescape(after);
      const w = text.length * size * 0.55, h = size;
      const anchor = attr(tag, 'text-anchor') ?? 'start';
      const dx = anchor === 'middle' ? -w / 2 : anchor === 'end' ? -w : 0;
      const rot = /rotate\((-?90)/.test(attr(tag, 'transform') ?? '');
      // Turned -90°, it reads up the page: its length runs along y, centered on y when anchored in the middle
      const along = anchor === 'middle' ? y : anchor === 'end' ? y + w / 2 : y - w / 2;
      const box = cut(rot ? { x0: x - h * 0.8, y0: along - w / 2, x1: x + h * 0.2, y1: along + w / 2 } : { x0: x + dx, y0: y - h * 0.8, x1: x + dx + w, y1: y + h * 0.2 });
      if (box) texts.push({ cls, text, box, x, y });
      continue;
    }
    if (/\b(hit|varea)\b/.test(cls) || /display:none/.test(tag)) continue;
    let b: Box | null = null;
    if (kind === 'rect') { const x = num(attr(tag, 'x')), y = num(attr(tag, 'y')), w = num(attr(tag, 'width')), h = num(attr(tag, 'height')); if ([x, y, w, h].every(Number.isFinite)) b = { x0: x, y0: y, x1: x + w, y1: y + h }; }
    else if (kind === 'line') { const a = [num(attr(tag, 'x1')), num(attr(tag, 'y1')), num(attr(tag, 'x2')), num(attr(tag, 'y2'))]; if (a.every(Number.isFinite)) b = { x0: Math.min(a[0], a[2]), y0: Math.min(a[1], a[3]), x1: Math.max(a[0], a[2]), y1: Math.max(a[1], a[3]) }; }
    else if (kind === 'circle') { const cx = num(attr(tag, 'cx')), cy = num(attr(tag, 'cy')), r = num(attr(tag, 'r')); if ([cx, cy, r].every(Number.isFinite)) b = { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r }; }
    else { const pts = (attr(tag, 'points') ?? '').trim().split(/\s+/).map((q) => q.split(',').map(Number)).filter((q) => q.length === 2 && q.every(Number.isFinite)); if (pts.length) b = { x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) }; }
    const c = b && cut(b);
    if (c) shapes.push(c);
  }
  return { texts, shapes };
}

/** The dimensions drawn on a sheet: id (view|dir|from|to|at), the text shown and what the model measures. */
export function sheetDims(svg: string): { id: string; view: string; dir: 'h' | 'v'; a: number; b: number; text: string; measured: string; hidden: boolean }[] {
  const out: ReturnType<typeof sheetDims> = [];
  for (const m of svg.matchAll(/<rect class="hit"([^>]*)\/>/g)) {
    const id = attr(m[1], 'data-dim');
    if (!id) continue;
    const parts = id.split('|');
    const [view, dir, a, b] = [parts.slice(0, -4).join('|'), parts[parts.length - 4], parts[parts.length - 3], parts[parts.length - 2]];
    out.push({ id, view, dir: dir as 'h' | 'v', a: Number(a), b: Number(b), text: unescape(attr(m[1], 'data-text') ?? ''), measured: unescape(attr(m[1], 'data-measured') ?? ''), hidden: attr(m[1], 'data-hidden') != null });
  }
  return out;
}

/** The views on a sheet and the paper inches per world inch each is drawn at (from its view area). */
function sheetViewScales(svg: string): { view: string; k: number }[] {
  return [...svg.matchAll(/<rect class="varea"([^>]*)\/>/g)].map((m) => ({ view: attr(m[1], 'data-view') ?? '', k: num(attr(m[1], 'data-k')) })).filter((v) => Number.isFinite(v.k));
}

/** Check one set of sheets. `edits` and `drawn` (dimension ids drawn while building the set) find orphaned dimension edits. */
export function drawingQA(sheets: Sheet[], paper: Paper, edits?: DrawingEdits, drawn?: Set<string>): QaFinding[] {
  const P = papers[paper];
  const inside = { x0: M - 0.005, y0: M - 0.005, x1: P.w - M + 0.005, y1: P.h - M + 0.005 };
  const titleTop = P.h - M - tbH(paper);
  const out: QaFinding[] = [];
  for (const sh of sheets) {
    const n = sh.number;
    const { texts, shapes } = walkSheet(sh.svg);
    // Off the printable area: text or lines past the sheet border (the page itself aside)
    const off = [...texts.map((t) => t.box), ...shapes.filter((b) => !(b.x0 <= 0.001 && b.y0 <= 0.001 && b.x1 >= P.w - 0.001))]
      .filter((b) => b.x0 < inside.x0 || b.y0 < inside.y0 || b.x1 > inside.x1 || b.y1 > inside.y1);
    if (off.length) out.push({ sheet: n, level: 'block', kind: 'outside', message: `${off.length} thing${off.length > 1 ? 's' : ''} drawn past the sheet border: they won’t print. Use a smaller scale or a larger sheet.`, x: off[0].x0, y: off[0].y0 });
    // Dimension figures over each other
    const dt = texts.filter((t) => /\bdt\b/.test(t.cls));
    const seen = new Set<string>();
    for (let i = 0; i < dt.length; i++) for (let j = i + 1; j < dt.length; j++) {
      const o = overlap(dt[i].box, dt[j].box);
      if (o > 0.4 * Math.min(area(dt[i].box), area(dt[j].box))) {
        const key = [dt[i].text, dt[j].text].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ sheet: n, level: 'warn', kind: 'overlap', message: `Dimensions ${dt[i].text} and ${dt[j].text} print over each other.`, x: dt[i].x, y: dt[i].y });
      }
    }
    // Drawing running into the title block (the title block's own text has no class)
    const intoTitle = texts.filter((t) => t.cls && t.box.y1 > titleTop + 0.02);
    if (intoTitle.length) out.push({ sheet: n, level: 'warn', kind: 'titleblock', message: `${intoTitle.length} label${intoTitle.length > 1 ? 's run' : ' runs'} into the title block (“${intoTitle[0].text}”).`, x: intoTitle[0].x, y: intoTitle[0].y });
    // Scale: each view drawn at the scale the sheet's views list, and the title block saying it
    const drawnAt = sheetViewScales(sh.svg);
    for (const v of sh.views ?? []) {
      const d = drawnAt.find((x) => x.view === v.key);
      // The view area's k is written to four places: compare within that rounding
      if (d && Math.abs(d.k * 12 - v.scale) > Math.max(0.002, v.scale * 0.003)) out.push({ sheet: n, level: 'block', kind: 'scale', message: `${v.label} is drawn at ${scaleName(d.k * 12)} but listed at ${scaleName(v.scale)}.` });
    }
    const stated = /Scale: ([^<]+)</.exec(sh.svg)?.[1]?.replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    const scalesUsed = [...new Set((sh.views ?? []).map((v) => v.scale))];
    if (stated && scalesUsed.length === 1 && !/as noted|varies|none|n\/a/i.test(stated) && stated !== scaleName(scalesUsed[0])) out.push({ sheet: n, level: 'block', kind: 'scale', message: `The title block says ${stated}, but the drawing is at ${scaleName(scalesUsed[0])}.` });
    if (stated && scalesUsed.length > 1 && !/as noted|varies|;/i.test(stated)) out.push({ sheet: n, level: 'warn', kind: 'scale', message: `Views at ${scalesUsed.map(scaleName).join(' and ')} under one title block scale (${stated}); each view should say its own.` });
    // The scale bar measures what it says
    const bar = /<g class="scalebar" data-perfoot="([\d.]+)" data-feet="(\d+)"><line class="sb" x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)"/.exec(sh.svg);
    if (bar) {
      const [perFoot, feet, x1, x2] = bar.slice(1).map(Number);
      if (Math.abs((x2 - x1) - perFoot * feet) > 0.002) out.push({ sheet: n, level: 'block', kind: 'scale', message: `The scale bar is ${(x2 - x1).toFixed(3)}" long but should be ${(perFoot * feet).toFixed(3)}".` });
      if (scalesUsed.length === 1 && Math.abs(perFoot - scalesUsed[0]) > 1e-6) out.push({ sheet: n, level: 'block', kind: 'scale', message: 'The scale bar isn’t at the drawing’s scale.' });
    }
    // A run of dimensions with nothing giving the overall, view by view and direction by direction
    const dims = sheetDims(sh.svg).filter((d) => !d.hidden);
    for (const view of new Set(dims.map((d) => d.view))) {
      if (!/^(elev|shop-elev|plan)/.test(view)) continue;
      for (const dir of ['h', 'v'] as const) {
        const mine = dims.filter((d) => d.view === view && d.dir === dir);
        if (mine.length < 2) continue;
        const lo = Math.min(...mine.map((d) => Math.min(d.a, d.b))), hi = Math.max(...mine.map((d) => Math.max(d.a, d.b)));
        if (!mine.some((d) => Math.min(d.a, d.b) <= lo + 1 / 16 && Math.max(d.a, d.b) >= hi - 1 / 16)) out.push({ sheet: n, level: 'warn', kind: 'overall', message: `${(sh.views ?? []).find((v) => v.key === view)?.label ?? view}: no overall ${dir === 'h' ? 'width' : 'height'} over the ${mine.length} ${dir === 'h' ? 'widths' : 'heights'} dimensioned.` });
      }
    }
    // Text typed over the model's dimensions
    const custom = dims.filter((d) => d.text && d.measured && d.text !== d.measured);
    for (const d of custom) out.push({ sheet: n, level: 'info', kind: 'custom', message: `Dimension shows “${d.text}” where the model measures ${d.measured} (typed by hand; prints in italics).` });
  }
  // Edits to dimensions no longer on any drawing
  if (edits?.dims && drawn) {
    for (const [id, e] of Object.entries(edits.dims)) {
      if (drawn.has(id) || (!e.text && !e.hidden && !e.off)) continue;
      const view = id.split('|').slice(0, -4).join('|');
      out.push({ sheet: '', level: 'info', kind: 'orphan', message: `A dimension edit in ${view}${e.text ? ` (“${e.text}”)` : e.hidden ? ' (hidden)' : ' (moved)'} no longer matches anything drawn: the design changed under it. It isn’t applied.` });
    }
  }
  const rank: Record<QaLevel, number> = { block: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** Orphaned dimension edits, each with the closest dimension now drawn in the same view and direction (to move it to). */
export function orphanEdits(edits: DrawingEdits | undefined, drawn: Set<string>): { id: string; nearest?: string }[] {
  if (!edits?.dims) return [];
  const parse = (id: string) => { const q = id.split('|'); return { view: q.slice(0, -4).join('|'), dir: q[q.length - 4], v: q.slice(-3).map(Number) }; };
  const ids = [...drawn];
  return Object.keys(edits.dims).filter((id) => !drawn.has(id)).map((id) => {
    const o = parse(id);
    let best: string | undefined, bestD = Infinity;
    for (const d of ids) {
      const q = parse(d);
      if (q.view !== o.view || q.dir !== o.dir) continue;
      const dist = Math.abs(q.v[0] - o.v[0]) + Math.abs(q.v[1] - o.v[1]) + Math.abs(q.v[2] - o.v[2]);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    return { id, nearest: best };
  });
}
