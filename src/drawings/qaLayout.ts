// Drawing QA measured in the browser, on the sheets as rendered: what the SVG reading in qa.ts can only
// estimate. HTML laid out on a sheet (tables, notes, the cover's index) that's taller or wider than its
// box is cut off on paper; text measured by the browser past the sheet border won't print; dimension
// figures measured over each other. Runs on the Drawings tab after the sheets are drawn.
import type { QaFinding } from './qa';
import type { Paper } from './sheets';
import { papers } from './sheets';

const M = 0.4;

/** Measure one rendered sheet (the element holding its <svg class="dwg">). */
export function measureSheet(el: Element, sheet: string, paper: Paper): QaFinding[] {
  const svg = el.querySelector('svg.dwg') as SVGSVGElement | null;
  if (!svg) return [];
  const P = papers[paper];
  const box = svg.getBoundingClientRect();
  if (!box.width || !box.height) return [];
  const k = box.width / P.w; // screen pixels per paper inch
  const toPaper = (r: DOMRect) => ({ x0: (r.left - box.left) / k, y0: (r.top - box.top) / k, x1: (r.right - box.left) / k, y1: (r.bottom - box.top) / k });
  const out: QaFinding[] = [];
  // HTML on the sheet: anything that doesn't fit its box is cut off when printed
  for (const d of el.querySelectorAll('foreignObject > div.fo')) {
    const frame = (d.parentElement as Element).getBoundingClientRect();
    // The div lays out as tall as its content; its frame (the foreignObject) is what prints
    const inner = [...d.children].reduce((r, c) => { const b = c.getBoundingClientRect(); return { bottom: Math.max(r.bottom, b.bottom), right: Math.max(r.right, b.right) }; }, { bottom: frame.top, right: frame.left });
    const over = (inner.bottom - frame.bottom) / k, wide = (inner.right - frame.right) / k;
    if (over > 0.02 || wide > 0.02) {
      const first = (d.textContent ?? '').trim().slice(0, 40);
      out.push({ sheet, level: 'block', kind: 'outside', message: `A table or note (“${first}…”) runs ${over > 0.02 ? `${over.toFixed(2)}" below` : `${wide.toFixed(2)}" past`} its space on the sheet: that part is cut off on paper (measured).` });
    }
  }
  // Text, as the browser draws it
  // (Text inside a clipped detail measures as if unclipped: the SVG check in qa.ts covers those)
  const texts = [...svg.querySelectorAll('text')].filter((t) => !t.closest('g[clip-path]')).map((t) => ({ t, r: toPaper(t.getBoundingClientRect()), cls: t.getAttribute('class') ?? '' })).filter((x) => x.r.x1 > x.r.x0);
  const off = texts.filter((x) => x.r.x0 < M - 0.01 || x.r.y0 < M - 0.01 || x.r.x1 > P.w - M + 0.01 || x.r.y1 > P.h - M + 0.01);
  if (off.length) out.push({ sheet, level: 'block', kind: 'outside', message: `${off.length} label${off.length > 1 ? 's run' : ' runs'} past the sheet border (“${(off[0].t.textContent ?? '').slice(0, 40)}”): ${off.length > 1 ? 'they' : 'it'} won’t print in full (measured).` });
  const dt = texts.filter((x) => /\bdt\b/.test(x.cls));
  const seen = new Set<string>();
  for (let i = 0; i < dt.length; i++) for (let j = i + 1; j < dt.length; j++) {
    const a = dt[i].r, b = dt[j].r;
    const o = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    const small = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
    if (small > 0 && o > 0.4 * small) {
      const key = [dt[i].t.textContent, dt[j].t.textContent].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ sheet, level: 'warn', kind: 'overlap', message: `Dimensions ${dt[i].t.textContent} and ${dt[j].t.textContent} print over each other (measured).` });
    }
  }
  return out;
}
