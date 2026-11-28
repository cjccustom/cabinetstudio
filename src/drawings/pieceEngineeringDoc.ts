// A bed's or case piece's engineering set, for the shop, from the same parts as its 3D view, drawings
// and estimate: overall views, the exploded view (shaped parts drawn as their shapes), each component
// identified, drawn and dimensioned, finished and rough, the joinery and how solid wood is let move,
// the hardware schedule, assembly (and how a bed comes apart), the checks, and the labor beside the
// shop's standards. Not an engineering rating (see the note on the set).
import type { TablePart } from '../model/tableParts';
import type { Outline } from '../model/joinery';
import type { PieceEngineering } from '../model/pieceEngineering';
import { explode } from './furnitureEng';
import { furnitureIso } from './furnitureIso';
import { pieceDrawingSvg } from './pieceViews';
import { drawingCss } from './draw';
import { fmt } from '../units';

const fi = (v: number) => fmt(Math.round(v * 16) / 16);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Each distinct part as a flat outline, numbered P1, P2…: its side profile where it's shaped, else its length by its width. */
export function partOutlines(parts: TablePart[]): (Outline & { id: string; grain: string })[] {
  const seen = new Map<string, Outline & { id: string; grain: string }>();
  for (const p of parts) {
    if (p.role === 'cushion' || p.role === 'metal' || p.role === 'post' || (p.qty ?? 1) <= 0) continue;
    const key = `${p.name}|${p.length.toFixed(3)}|${p.width.toFixed(3)}|${p.thick.toFixed(3)}`;
    if (seen.has(key)) continue;
    const pts: [number, number][] = p.sideProfile?.length ? p.sideProfile.map(([x, y]) => [x - Math.min(...p.sideProfile!.map((q) => q[0])), y] as [number, number]) : [[0, 0], [p.length, 0], [p.length, p.width], [0, p.width]];
    seen.set(key, { id: `P${seen.size + 1}`, name: p.name, qty: p.qty ?? 1, thick: p.thick, pts, grain: p.role === 'slat' ? 'along the slat' : 'along the length' });
  }
  return [...seen.values()];
}

function outlineSvg(o: Outline & { id: string }, W = 340, H = 110): string {
  const xs = o.pts.map((p) => p[0]), ys = o.pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const s = Math.min((W - 60) / Math.max(1, maxX - minX), (H - 40) / Math.max(1, maxY - minY));
  const X = (x: number) => 30 + (x - minX) * s, Y = (y: number) => H - 22 - (y - minY) * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif" font-size="10">
<polygon points="${o.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}" fill="#f3ece0" stroke="#222"/>
<text x="${X(minX) + 4}" y="${Y(maxY) + 12}" font-weight="700">${esc(o.id)}</text>
<line x1="${X(minX)}" y1="${H - 8}" x2="${X(maxX)}" y2="${H - 8}" stroke="#555"/><text x="${(X(minX) + X(maxX)) / 2}" y="${H - 10}" text-anchor="middle">${fi(maxX - minX)}</text>
<line x1="${W - 18}" y1="${Y(minY)}" x2="${W - 18}" y2="${Y(maxY)}" stroke="#555"/><text x="${W - 14}" y="${(Y(minY) + Y(maxY)) / 2}" transform="rotate(-90 ${W - 14} ${(Y(minY) + Y(maxY)) / 2})" text-anchor="middle">${fi(maxY - minY)}</text>
</svg>`;
}

export function pieceEngineeringHtml(o: { kind: 'bed' | 'case'; name: string; size: string; species: string; parts: TablePart[]; e: PieceEngineering; company: string[]; job: string; client?: string; disclaimer?: string }): string {
  const { e } = o;
  const parts = o.parts.filter((p) => p.role !== 'cushion' || o.kind === 'bed');
  const overall = pieceDrawingSvg({ id: 'eng', name: o.name, kind: o.kind, parts, scope: '', checks: [], notes: '', heights: [], size: o.size }, 10, 3.4);
  const iso = furnitureIso(explode(parts.filter((p) => p.role !== 'cushion')), { x: 0.3, y: 0.3, w: 9.4, h: 6.4 }, '#c8a77e');
  const outlines = partOutlines(parts);
  const idOf = new Map(outlines.map((x) => [x.name, x.id]));
  const sec = (title: string, inner: string) => `<section><h2>${esc(title)}</h2>${inner}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.name)}: engineering set</title><style>
body{font:12px/1.45 -apple-system,system-ui,Helvetica,Arial,sans-serif;color:#1d1d1d;max-width:1050px;margin:0 auto;padding:18px}
h1{font-size:22px;margin:0}h2{font-size:15px;border-bottom:1px solid #bbb;margin:22px 0 8px;padding-bottom:3px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e2e2e2;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f4f4f2}
.num{text-align:right;white-space:nowrap}.warn{color:#8a3b12}.muted{color:#666}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:12px}
figure{margin:0}figcaption{font-weight:600;margin-bottom:4px}.views svg{width:100%;height:auto}
${drawingCss}
@media print{section{break-inside:avoid-page}}
</style></head><body>
<header><p class="muted">${o.company.map(esc).join(' · ')}</p><h1>${esc(o.name)}: engineering set</h1><p>${esc(o.job)}${o.client ? ` · ${esc(o.client)}` : ''} · ${esc(o.size)} · ${esc(o.species)}</p><p class="muted">${esc(e.note)}</p>${o.disclaimer ? `<p class="muted">${esc(o.disclaimer)}</p>` : ''}</header>
${sec('Overall', `<div class="views">${overall}</div>`)}
${sec('Exploded', `<div class="views"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 7" class="dwg">${iso}</svg></div>`)}
${sec('Components: finished and rough', `<table><tr><th>ID</th><th>Part</th><th class="num">Qty</th><th class="num">Finished L × W × T</th><th class="num">Rough L × W</th><th>Stock</th><th class="num">BF each</th><th>Grain</th><th>Joints</th></tr>${e.components.map((c) => `<tr><td>${esc(idOf.get(c.name) ?? '')}</td><td>${esc(c.name)}${c.note ? `<br><span class="muted">${esc(c.note)}</span>` : ''}</td><td class="num">${c.qty}</td><td class="num">${fi(c.finished.l)} × ${fi(c.finished.w)} × ${fi(c.finished.t)}</td><td class="num">${c.bfEach ? `${fi(c.rough.l)} × ${fi(c.rough.w)}` : '—'}</td><td>${esc(c.rough.nominal)}</td><td class="num">${c.bfEach ? c.bfEach.toFixed(2) : '—'}</td><td>${esc(c.grain)}</td><td>${c.joints.join(', ')}</td></tr>`).join('')}</table><p>Solid wood: ${e.bf.finished} BF finished, ${e.bf.rough} rough, <b>${e.bf.withWaste} to buy</b> with 15% waste. Rough sizes allow 1" in length and 1/4" in width for milling. Sheet goods are listed by size only.</p>`)}
${sec('Component drawings', `<div class="grid">${outlines.map((x) => `<figure><figcaption>${esc(x.id)} ${esc(x.name)} × ${x.qty}, ${fi(x.thick)} thick, grain ${esc(x.grain)}</figcaption>${outlineSvg(x)}</figure>`).join('')}</div><p class="muted">The same outlines, identified the same way, are in the DXF.</p>`)}
${sec('Joinery', `<table><tr><th>Joint</th><th>Detail</th><th class="num">Count</th><th class="num">Fit</th></tr>${e.joints.map((j) => `<tr><td>${j.id}: ${esc(j.label)}</td><td>${esc(j.detail)}</td><td class="num">${j.count}</td><td class="num">${j.clearance < 0.05 ? `${j.clearance.toFixed(3)}"` : fi(j.clearance)}</td></tr>`).join('')}</table>`)}
${sec('Hardware schedule', `<table><tr><th>Item</th><th class="num">Qty</th><th>Spec</th><th>For</th></tr>${e.fasteners.map((f) => `<tr><td>${esc(f.name)}</td><td class="num">${f.qty}</td><td>${esc(f.spec)}</td><td>${esc(f.for)}</td></tr>`).join('')}</table>`)}
${sec('Wood movement', e.movementNotes.length ? `<ul>${e.movementNotes.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : `<p>${esc(e.movement.note)}</p>`)}
${sec('Assembly', `<ol>${e.assembly.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>${e.disassembly.length ? `<p><b>Taking it apart:</b> ${e.disassembly.map(esc).join(' ')}</p>` : ''}`)}
${sec('Checks', e.checks.length ? `<ul>${e.checks.map((c) => `<li class="warn">${esc(c)}</li>`).join('')}</ul><p class="muted">${esc(e.note)}</p>` : `<p>No geometry concerns found.</p><p class="muted">${esc(e.note)}</p>`)}
${sec('Labor (engineering estimate)', `<table>${e.minutes.map((m) => `<tr><td>${esc(m.label)}</td><td class="num">${(m.minutes / 60).toFixed(1)} h</td></tr>`).join('')}<tr><th>From the joinery</th><th class="num">${e.hours.toFixed(1)} h</th></tr><tr><td class="muted">The shop’s standards for the whole piece</td><td class="num muted">${e.standardsHours ? `${e.standardsHours.toFixed(1)} h` : '—'}</td></tr></table><p class="muted">For comparison only: the price uses the shop’s standards. A faster method doesn’t lower the price by itself.</p>`)}
</body></html>`;
}
