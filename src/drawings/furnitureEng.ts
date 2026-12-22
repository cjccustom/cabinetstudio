// A table-type piece's engineering set, for the shop: the overall views (plan, side, end, edge section),
// an exploded view, each component drawn and dimensioned with its finished and rough sizes, the joinery
// details (mortise and tenon or its alternative, how the top is held on, breadboard ends), the stock
// list with board feet, the hardware schedule, assembly notes, how much the top will move, the checks,
// and the labor estimate beside the shop's standards. Drawn from the same parts as the 3D view, the
// cut list and the price.
import type { DiningTable } from '../model/furniture';
import { tableParts, type TablePart } from '../model/tableParts';
import { componentOutlines, dominoFor, engineer, panelGap, tenonThickness, type Engineering } from '../model/joinery';
import { APRON_SET, APRON_T } from '../model/tableParts';
import { tableViews } from './tableViews';
import { furnitureIso } from './furnitureIso';
import { drawingCss } from './draw';
import { fmt } from '../units';

const fi = (v: number) => fmt(Math.round(v * 16) / 16);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The parts pulled apart from the middle, so each can be seen: an exploded view's boxes. */
export function explode(parts: TablePart[], k = 0.6): TablePart[] {
  return parts.map((p) => ({
    ...p,
    boxes: p.boxes.map((b) => {
      const c = [b.min[0] + b.size[0] / 2, b.min[1] + b.size[1] / 2, b.min[2] + b.size[2] / 2];
      const lift = p.role === 'top' || p.role === 'breadboard' || p.role === 'lip' ? 14 : p.role === 'apron' ? 5 : 0;
      return { ...b, min: [b.min[0] + c[0] * k * (p.role === 'leg' ? 0.5 : 0.25), b.min[1] + lift, b.min[2] + c[2] * k * (p.role === 'leg' ? 0.5 : 0.25)] as [number, number, number] };
    }),
  }));
}

/** One flat component drawn to fit a box, dimensioned overall. */
function componentSvg(o: { name: string; pts: [number, number][]; holes?: { x: number; y: number; w: number; h: number; note: string }[] }, W = 360, H = 120): string {
  const xs = o.pts.map((p) => p[0]), ys = o.pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const s = Math.min((W - 60) / Math.max(1, maxX - minX), (H - 40) / Math.max(1, maxY - minY));
  const X = (x: number) => 30 + (x - minX) * s, Y = (y: number) => H - 22 - (y - minY) * s;
  const poly = o.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ');
  const holes = (o.holes ?? []).map((h) => `<rect x="${X(h.x).toFixed(1)}" y="${Y(h.y + h.h).toFixed(1)}" width="${(h.w * s).toFixed(1)}" height="${(h.h * s).toFixed(1)}" fill="none" stroke="#333" stroke-dasharray="3 2"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif" font-size="10">
<polygon points="${poly}" fill="#f3ece0" stroke="#222" stroke-width="1"/>${holes}
<line x1="${X(minX)}" y1="${H - 8}" x2="${X(maxX)}" y2="${H - 8}" stroke="#555"/><text x="${(X(minX) + X(maxX)) / 2}" y="${H - 10}" text-anchor="middle">${fi(maxX - minX)}</text>
<line x1="${W - 18}" y1="${Y(minY)}" x2="${W - 18}" y2="${Y(maxY)}" stroke="#555"/><text x="${W - 14}" y="${(Y(minY) + Y(maxY)) / 2}" transform="rotate(-90 ${W - 14} ${(Y(minY) + Y(maxY)) / 2})" text-anchor="middle">${fi(maxY - minY)}</text>
</svg>`;
}

/** Joinery details, enlarged: the rail-to-leg joint as chosen, the top attachment, and breadboard ends. */
export function joineryDetails(t: DiningTable, e: Engineering): { title: string; svg: string; note: string }[] {
  const out: { title: string; svg: string; note: string }[] = [];
  const tt = tenonThickness(APRON_T);
  const leg = t.legSize || 2.5;
  // About half size, smaller for a big leg so it fits
  const S = Math.min(60, 130 / leg);
  if (t.base === 'legs' && !t.metal) {
    const kind = t.joinery ?? 'mortise-tenon';
    // Plan section at the corner: the leg, the apron coming in, the tenon (or loose tenon / dowels) inside the leg
    const w = 380, ox = 30, oy = 30, h = oy + leg * S + 56;
    const legPx = leg * S, aT = APRON_T * S, set = 0.75 * S;
    const ten = kind === 'dowel' ? 1.0625 * S : 1 * S;
    const dm = kind === 'loose-tenon' ? dominoFor(APRON_T, leg - (APRON_SET + (APRON_T + (dominoFor(APRON_T, 9)?.t ?? 8) / 25.4) / 2)) : null;
    const body = `<rect x="${ox}" y="${oy}" width="${legPx}" height="${legPx}" fill="#efe4d0" stroke="#222"/>
<rect x="${ox + legPx}" y="${oy + set}" width="${w - ox - legPx - 10}" height="${aT}" fill="#f6efe3" stroke="#222"/>
${kind === 'dowel' ? `<rect x="${ox + legPx - ten}" y="${oy + set + aT / 2 - 0.1875 * S}" width="${ten * 2}" height="${0.375 * S}" fill="#d8c3a0" stroke="#222" stroke-dasharray="3 2"/>`
    : dm ? `<rect x="${ox + legPx - dm.leg / 25.4 * S}" y="${oy + set + (aT - dm.t / 25.4 * S) / 2}" width="${(dm.leg + dm.rail) / 25.4 * S}" height="${dm.t / 25.4 * S}" rx="2" fill="#d8c3a0" stroke="#222"/>`
    : `<rect x="${ox + legPx - ten}" y="${oy + set + (aT - tt * S) / 2}" width="${ten}" height="${tt * S}" fill="#d8c3a0" stroke="#222"/>`}
<text x="${ox + legPx / 2}" y="${oy + legPx + 16}" text-anchor="middle">Leg ${fi(leg)} sq.</text>
<text x="${ox + legPx + 8}" y="${oy + set - 6}">Apron ${fi(APRON_T)}, set back ${fi(0.75)}</text>
<text x="${ox}" y="${h - 10}">${kind === 'mortise-tenon' ? `Tenon ${fi(tt)} × ${fi(1)}; mortise ${fi(1 + 1 / 16)} deep; snug (0.005")` : kind === 'loose-tenon' ? (dm ? `Festool Domino ${dm.t} × ${dm.length}: ${dm.leg} mm into the leg, ${dm.rail} mm into the apron` : 'No room for a Domino where the aprons meet: stagger them') : '3/8" × 2" dowels, holes 1-1/16" each side'}</text>`;
    out.push({ title: `Rail into leg: ${kind === 'mortise-tenon' ? 'mortise and tenon' : kind === 'loose-tenon' ? 'loose tenon' : 'dowels'} (plan section, about half size)`, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Helvetica, Arial, sans-serif" font-size="10">${body}</svg>`, note: e.joints.find((j) => /into the legs/.test(j.label))?.detail ?? '' });
    // Dominos: both aprons into the leg, to show their mortises clear each other, and the centre stretcher of an H
    if (kind === 'loose-tenon' && dm) {
      const svgOf = (w2: number, h2: number, b: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w2} ${h2}" width="${w2}" height="${h2}" font-family="Helvetica, Arial, sans-serif" font-size="10">${b}</svg>`;
      const d = dm.leg / 25.4, dt = dm.t / 25.4, mid = 0.75 + APRON_T / 2;
      const px = (v: number) => (v * S).toFixed(1);
      const W2 = 30 + (leg + 1.6) * S + 20, H2 = 30 + (leg + 1.6) * S + 40;
      const X = (v: number) => (30 + v * S).toFixed(1), Y = (v: number) => (30 + v * S).toFixed(1);
      const gap = leg - d - (mid + dt / 2);
      const b2 = `<rect x="${X(0)}" y="${Y(0)}" width="${px(leg)}" height="${px(leg)}" fill="#efe4d0" stroke="#222"/>
<rect x="${X(leg)}" y="${Y(0.75)}" width="${px(1.6)}" height="${px(APRON_T)}" fill="#f6efe3" stroke="#222"/>
<rect x="${X(0.75)}" y="${Y(leg)}" width="${px(APRON_T)}" height="${px(1.6)}" fill="#f6efe3" stroke="#222"/>
<rect x="${X(leg - d)}" y="${Y(mid - dt / 2)}" width="${px(d + dm.rail / 25.4)}" height="${px(dt)}" rx="2" fill="#7aa6d6" stroke="#1d4f86"/>
<rect x="${X(mid - dt / 2)}" y="${Y(leg - d)}" width="${px(dt)}" height="${px(d + dm.rail / 25.4)}" rx="2" fill="#9bd08f" stroke="#2f6b23"/>
<text x="${X(0)}" y="22">Outside faces at top and left</text>
<text x="${X(0)}" y="${(H2 - 8).toFixed(0)}">${dm.leg} mm deep in the leg; mortises ${(gap * 25.4).toFixed(1)} mm apart</text>`;
      out.push({ title: `Both aprons into the leg: Festool Dominos ${dm.t} × ${dm.length} (plan section, about half size)`, svg: svgOf(W2, H2, b2), note: e.joints.find((j) => /Apron, long side into the legs/.test(j.label))?.detail ?? '' });
      const cj = e.joints.find((j) => /Stretcher, center into the end stretchers/.test(j.label));
      const parts = tableParts(t);
      const es = parts.find((p) => p.name === 'Stretcher, end'), cs = parts.find((p) => p.name === 'Stretcher, center');
      const cm = cj && es && cs ? dominoFor(cs.thick, es.thick - 0.25 + 1 / 32) : null;
      if (cj && es && cs && cm) {
        const S3 = 60, ht = es.thick, ct = cs.thick, d3 = cm.leg / 25.4, t3 = cm.t / 25.4;
        const W3 = 470, H3 = 40 + 2.6 * S3;
        const X3 = (v: number) => (40 + v * S3).toFixed(1), Y3 = (v: number) => (30 + v * S3).toFixed(1);
        const b3 = `<rect x="${X3(0)}" y="${Y3(0)}" width="${ht * S3}" height="${2.4 * S3}" fill="#efe4d0" stroke="#222"/>
<rect x="${X3(ht)}" y="${Y3(1.2 - ct / 2)}" width="${(W3 - 60 - (40 + ht * S3)).toFixed(1)}" height="${ct * S3}" fill="#f6efe3" stroke="#222"/>
<rect x="${X3(ht - d3)}" y="${Y3(1.2 - t3 / 2)}" width="${((d3 + cm.rail / 25.4) * S3).toFixed(1)}" height="${(t3 * S3).toFixed(1)}" rx="2" fill="#d8c3a0" stroke="#222"/>
<text x="${X3(0)}" y="22">End stretcher ${fi(ht)} thick</text>
<text x="${X3(ht) }" y="${Y3(1.2 - ct / 2 - 0.1)}">Centre stretcher ${fi(ct)}</text>
<text x="${X3(0)}" y="${(H3 - 8).toFixed(0)}">${cm.leg} mm into the end stretcher, ${((ht - d3) * 25.4).toFixed(1)} mm left behind; ${cm.rail} mm into the centre stretcher</text>`;
        out.push({ title: `Centre stretcher into the end stretcher: Festool Domino ${cm.t} × ${cm.length} (plan section, about full size)`, svg: svgOf(W3, H3, b3), note: cj.detail });
      }
    }
  }
  if (!t.metal) {
    const a = t.topAttach ?? 'buttons';
    const w = 300, h = 170;
    const top = `<rect x="20" y="30" width="260" height="${(t.top || 1) * 40}" fill="#efe4d0" stroke="#222"/>`;
    const apron = `<rect x="150" y="${30 + (t.top || 1) * 40}" width="${APRON_T * 40}" height="100" fill="#f6efe3" stroke="#222"/>`;
    const fix = a === 'buttons' ? `<rect x="${150 + APRON_T * 40 - 10}" y="${30 + (t.top || 1) * 40 + 15}" width="10" height="10" fill="#fff" stroke="#222"/><rect x="${150 + APRON_T * 40 - 10 - 6}" y="${30 + (t.top || 1) * 40}" width="46" height="28" fill="#d8c3a0" stroke="#222"/><text x="200" y="${30 + (t.top || 1) * 40 + 44}">button; ${fi(e.movement.slot)} gap</text>`
      : a === 'figure8' ? `<circle cx="${150 + APRON_T * 20}" cy="${30 + (t.top || 1) * 40 + 4}" r="10" fill="#bbb" stroke="#222"/><text x="200" y="${30 + (t.top || 1) * 40 + 20}">figure-8, recessed</text>`
      : `<path d="M ${150 + APRON_T * 40 - 8} ${30 + (t.top || 1) * 40 + 16} h 30 v -16 h 14" fill="none" stroke="#222" stroke-width="2"/><text x="200" y="${30 + (t.top || 1) * 40 + 30}">Z-clip in a kerf</text>`;
    out.push({ title: `Top attachment: ${a === 'buttons' ? 'wood buttons' : a === 'figure8' ? 'figure-8 fasteners' : 'Z-clips'} (section through a long apron)`, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Helvetica, Arial, sans-serif" font-size="10">${top}${apron}${fix}</svg>`, note: e.movement.note });
  }
  if (t.breadboard) {
    const w = 320, h = 140;
    out.push({ title: 'Breadboard end (plan, the end of the top)', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Helvetica, Arial, sans-serif" font-size="10"><rect x="20" y="30" width="200" height="80" fill="#efe4d0" stroke="#222"/><rect x="220" y="20" width="40" height="100" fill="#f6efe3" stroke="#222"/>${[35, 70, 105].map((y, i) => `<rect x="205" y="${y - 6}" width="45" height="12" fill="#d8c3a0" stroke="#222"/><ellipse cx="240" cy="${y}" rx="${i === 1 ? 3 : 7}" ry="3" fill="#fff" stroke="#222"/>`).join('')}<text x="20" y="${h - 8}">Glued at the center tenon only; outer pegs in holes elongated ${fi(e.movement.slot)} each way</text></svg>`, note: e.joints.find((j) => j.kind === 'breadboard')?.detail ?? '' });
  }
  return out;
}

/** The whole engineering set as one document. */
export function engineeringHtml(t: DiningTable, who: { company: string[]; job: string; client?: string; disclaimer?: string }): string {
  const e = engineer(t);
  const parts = tableParts(t);
  const overall = tableViews(t, { plan: { x: 0.4, y: 0.4, w: 6.2, h: 3.2 }, side: { x: 0.4, y: 3.9, w: 6.2, h: 2.8 }, end: { x: 6.9, y: 3.9, w: 3.2, h: 2.8 }, section: { x: 6.9, y: 0.4, w: 3.2, h: 3.2 } });
  const iso = furnitureIso(explode(parts), { x: 0.3, y: 0.3, w: 9.4, h: 6.4 }, '#c8a77e');
  const outlines = componentOutlines(t);
  const dt = (v: number) => v.toFixed(2).replace(/\.00$/, '');
  const panel = t.base === 'legs' && t.shelf === 'solid' ? panelGap(t.width - 2 * (t.legSize ?? 2), t.species) : null;
  const assembly = [
    'Mill all parts from rough: joint, plane, rip, crosscut to the finished sizes below; leave the top boards long.',
    t.base === 'legs' ? `Lay out and cut the ${t.joinery === 'dowel' ? 'dowel holes' : t.joinery === 'loose-tenon' ? 'loose-tenon mortises' : 'mortises in the legs, then the tenons on the aprons and stretchers'}; dry fit every joint.` : 'Cut the through tenons on the posts and the mortises in the feet and cleats; dry fit.',
    ...(t.leg === 'tapered' || t.leg === 'tapered4' || t.leg === 'sabre' || t.leg === 'custom' ? ['Shape the legs after the mortises are cut (square stock is easier to hold).'] : []),
    ...(t.apronArch || t.stretcherArch ? ['Cut the arches from a template; flush trim; sand the curves fair.'] : []),
    `Cut the ${t.topAttach === 'figure8' ? 'figure-8 recesses' : t.topAttach === 'zclips' ? 'kerf for the Z-clips' : 'groove for the buttons'} in the aprons before glue-up.`,
    'Glue up the ends first (two legs and an end apron), check square and flat, then join them with the long aprons and stretchers.',
    'Glue up the top; flatten; cut to size; rout the edge.' + (t.breadboard ? ' Fit the breadboard ends: glue the center tenon only, peg the outer ones through elongated holes.' : ''),
    'Sand and finish the base and the top separately; finish both faces of the top alike.',
    `Fasten the top so it can move (${fi(e.movement.slot)} each way): see the attachment detail.`,
  ];
  const sec = (title: string, inner: string) => `<section><h2>${esc(title)}</h2>${inner}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(t.name)}: engineering set</title><style>
body{font:12px/1.45 -apple-system,system-ui,Helvetica,Arial,sans-serif;color:#1d1d1d;max-width:1050px;margin:0 auto;padding:18px}
h1{font-size:22px;margin:0}h2{font-size:15px;border-bottom:1px solid #bbb;margin:22px 0 8px;padding-bottom:3px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e2e2e2;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f4f4f2}
.num{text-align:right;white-space:nowrap}.warn{color:#8a3b12}.muted{color:#666}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:12px}
figure{margin:0}figcaption{font-weight:600;margin-bottom:4px}.views svg{width:100%;height:auto}
${drawingCss}
@media print{section{break-inside:avoid-page}}
</style></head><body>
<header><p class="muted">${who.company.map(esc).join(' · ')}</p><h1>${esc(t.name)}: engineering set</h1><p>${esc(who.job)}${who.client ? ` · ${esc(who.client)}` : ''} · ${dt(t.length)}" × ${dt(t.width)}" × ${dt(t.height)}" · ${esc(t.species)}</p><p class="muted">${esc(e.note)}</p>${who.disclaimer ? `<p class="muted">${esc(who.disclaimer)}</p>` : ''}</header>
${sec('Overall: plan, side, end, edge section', `<div class="views"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10.5 7" class="dwg">${overall.svg}</svg></div>`)}
${sec('Exploded', `<div class="views"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 7" class="dwg">${iso}</svg></div>`)}
${sec('Components: finished and rough', `<table><tr><th>Part</th><th class="num">Qty</th><th class="num">Finished L × W × T</th><th class="num">Rough L × W</th><th>Stock</th><th class="num">BF each</th><th>Grain</th><th>Joints</th></tr>${e.components.map((c) => `<tr><td>${esc(c.name)}${c.note ? `<br><span class="muted">${esc(c.note)}</span>` : ''}</td><td class="num">${c.qty}</td><td class="num">${fi(c.finished.l)} × ${fi(c.finished.w)} × ${fi(c.finished.t)}</td><td class="num">${fi(c.rough.l)} × ${fi(c.rough.w)}</td><td>${esc(c.rough.nominal)}</td><td class="num">${c.bfEach.toFixed(2)}</td><td>${esc(c.grain)}</td><td>${c.joints.join(', ')}</td></tr>`).join('')}</table><p>Board feet: ${e.bf.finished} finished, ${e.bf.rough} rough, <b>${e.bf.withWaste} to buy</b> with 15% waste. Rough sizes allow 1" in length and 1/4" in width for milling.</p>`)}
${sec('Component drawings', `<div class="grid">${outlines.map((o) => `<figure><figcaption>${esc(o.name)} × ${o.qty}, ${fi(o.thick)} thick</figcaption>${componentSvg(o)}</figure>`).join('')}</div><p class="muted">Dashed: mortises. These outlines are also in the DXF for a CNC.</p>`)}
${sec('Joinery details', `<div class="grid">${joineryDetails(t, e).map((d) => `<figure><figcaption>${esc(d.title)}</figcaption>${d.svg}<p class="muted">${esc(d.note)}</p></figure>`).join('')}</div><table><tr><th>Joint</th><th>Detail</th><th class="num">Count</th><th class="num">Fit</th></tr>${e.joints.map((j) => `<tr><td>${j.id}: ${esc(j.label)}</td><td>${esc(j.detail)}</td><td class="num">${j.count}</td><td class="num">${j.clearance < 0.05 ? `${j.clearance.toFixed(3)}"` : fi(j.clearance)}</td></tr>`).join('')}</table>`)}
${sec('Hardware schedule', `<table><tr><th>Item</th><th class="num">Qty</th><th>Spec</th><th>For</th></tr>${e.fasteners.map((f) => `<tr><td>${esc(f.name)}</td><td class="num">${f.qty}</td><td>${esc(f.spec)}</td><td>${esc(f.for)}</td></tr>`).join('')}</table>`)}
${sec('Wood movement', `<p>${esc(e.movement.note)}</p>${panel ? `<p>Solid shelf panel: about ${fi(panel.movement)} of movement; leave ${fi(panel.eachSide)} each side.</p>` : ''}`)}
${sec('Assembly', `<ol>${assembly.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`)}
${sec('Checks', e.checks.length ? `<ul>${e.checks.map((c) => `<li class="warn">${esc(c)}</li>`).join('')}</ul>` : '<p>No geometry concerns found.</p>' + `<p class="muted">${esc(e.note)}</p>`)}
${sec('Labor (engineering estimate)', `<table>${e.minutes.map((m) => `<tr><td>${esc(m.label)}</td><td class="num">${(m.minutes / 60).toFixed(1)} h</td></tr>`).join('')}<tr><th>Base, joinery and top attachment</th><th class="num">${e.hours.toFixed(1)} h</th></tr><tr><td class="muted">The shop’s standards for the same work</td><td class="num muted">${e.standardsHours.toFixed(1)} h</td></tr></table><p class="muted">The price uses the shop’s standards unless this piece is set to price from its joinery.</p>`)}
</body></html>`;
}
