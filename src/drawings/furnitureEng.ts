// A table-type piece's engineering set, for the shop: the overall views (plan, side, end, edge section),
// an exploded view, each component drawn and dimensioned with its finished and rough sizes, the joinery
// details (mortise and tenon or its alternative, how the top is held on, breadboard ends), the stock
// list with board feet, the hardware schedule, assembly notes, how much the top will move, the checks,
// and the labor estimate beside the shop's standards. Drawn from the same parts as the 3D view, the
// cut list and the price.
import type { DiningTable } from '../model/furniture';
import { tableParts, type TablePart } from '../model/tableParts';
import { boltClearance, buttonFit, componentOutlines, dominoFor, engineer, panelGap, tenonThickness, type Engineering } from '../model/joinery';
import { APRON_SET, APRON_T, cornerBlock } from '../model/tableParts';
import { tableViews } from './tableViews';
import { furnitureIso } from './furnitureIso';
import { drawingCss } from './draw';
import { fmt } from '../units';
import type { SolidRequirement } from '../model/solidStock';

const fi = (v: number) => fmt(Math.round(v * 16) / 16);
const f32 = (v: number) => fmt(Math.round(v * 32) / 32);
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
export function joineryDetails(t: DiningTable, e: Engineering): { title: string; svg: string; note: string; wide?: boolean }[] {
  const out: { title: string; svg: string; note: string; wide?: boolean }[] = [];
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
    // Dominos, dimensioned: both aprons into the leg (plan and elevation), the centre stretcher of an H into an end
    // stretcher, a schedule of every Domino joint, and the corner-block hanger bolt's path where there are blocks
    if (kind === 'loose-tenon' && dm) {
      const svgOf = (w2: number, h2: number, b: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w2} ${h2}" width="${w2}" height="${h2}" font-family="Helvetica, Arial, sans-serif" font-size="10"><defs><marker id="ar" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0L6,3L0,6z" fill="#333"/></marker></defs>${b}</svg>`;
      const mmT = (v: number) => `${(v * 25.4).toFixed(1)} mm`;
      // A dimension line from (x1,y1) to (x2,y2) with its label offset to one side
      const dim = (x1: number, y1: number, x2: number, y2: number, label: string, dx = 0, dy = -4, anchor = 'middle') => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#333" stroke-width="0.8" marker-start="url(#ar)" marker-end="url(#ar)"/><text x="${((x1 + x2) / 2 + dx).toFixed(1)}" y="${((y1 + y2) / 2 + dy).toFixed(1)}" text-anchor="${anchor}" font-size="9">${label}</text>`;
      const ext = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#999" stroke-width="0.5" stroke-dasharray="2 2"/>`;
      const d = dm.leg / 25.4, dr = dm.rail / 25.4, dt = dm.t / 25.4, mid = 0.75 + APRON_T / 2;
      const S2 = Math.min(90, 200 / leg), ox2 = 110, oy2 = 50, X = (v: number) => ox2 + v * S2, Y = (v: number) => oy2 + v * S2;
      const reach = leg + dr + 0.5;
      const W2 = Math.ceil(X(reach) + 40), H2 = Math.ceil(Y(reach) + 60);
      const gap = leg - d - (mid + dt / 2);
      const parts = tableParts(t);
      const blocks = parts.find((p) => p.role === 'block');
      const clear = blocks ? boltClearance(t, leg) : null;
      let b2 = `<rect x="${X(0)}" y="${Y(0)}" width="${leg * S2}" height="${leg * S2}" fill="#efe4d0" stroke="#222"/>
<rect x="${X(leg)}" y="${Y(0.75)}" width="${(reach - leg) * S2}" height="${APRON_T * S2}" fill="#f6efe3" stroke="#222"/>
<rect x="${X(0.75)}" y="${Y(leg)}" width="${APRON_T * S2}" height="${(reach - leg) * S2}" fill="#f6efe3" stroke="#222"/>
<rect x="${X(leg - d)}" y="${Y(mid - dt / 2)}" width="${(d + dr) * S2}" height="${dt * S2}" rx="2" fill="#7aa6d6" stroke="#1d4f86"/>
<rect x="${X(mid - dt / 2)}" y="${Y(leg - d)}" width="${dt * S2}" height="${(d + dr) * S2}" rx="2" fill="#9bd08f" stroke="#2f6b23"/>
<text x="${X(0)}" y="${Y(0) - 30}" fill="#666">outside face (top)</text>
<text x="${X(0) - 6}" y="${Y(leg) + 14}" fill="#666" text-anchor="end">outside face (left)</text>
<text x="${X(leg) + 6}" y="${Y(0.75) - 4}" font-size="9">long apron ${fi(APRON_T)}</text>
<text x="${X(0.75 + APRON_T) + 4}" y="${Y(reach) - 4}" font-size="9">end apron</text>
${ext(X(leg), Y(mid), X(leg), Y(-0.25))}${ext(X(leg - d), Y(mid - dt / 2), X(leg - d), Y(-0.25))}${dim(X(leg - d), Y(-0.2), X(leg), Y(-0.2), `${dm.leg} mm`)}
${ext(X(leg + dr), Y(mid), X(leg + dr), Y(-0.25))}${dim(X(leg), Y(-0.2), X(leg + dr), Y(-0.2), `${dm.rail} mm`)}
${ext(X(0), Y(mid), X(-0.25), Y(mid))}${dim(X(-0.2), Y(0), X(-0.2), Y(mid), `${fi(mid)}`, 4, 3, 'start')}
${ext(X(0), Y(leg), X(-0.8), Y(leg))}${ext(X(0), Y(0), X(-0.8), Y(0))}${dim(X(-0.75), Y(0), X(-0.75), Y(leg), `leg ${fi(leg)}`, -4, 3, 'end')}
${dim(X(mid + dt / 2), Y(leg - d - 0.12), X(leg - d), Y(leg - d - 0.12), `${(gap * 25.4).toFixed(1)} mm`, 0, -4)}`;
      if (blocks && clear != null) {
        // The hanger bolt along the diagonal from the leg's inside corner, and its clearance to the mortise corner
        const cb = cornerBlock(leg, t.apron), r = 5 / 32, L0 = leg + cb.gap / Math.SQRT2, L1 = leg - 1.75 / Math.SQRT2 - 0.35;
        b2 += `<line x1="${X(L0 + 0.6)}" y1="${Y(L0 + 0.6)}" x2="${X(L1)}" y2="${Y(L1)}" stroke="#b33" stroke-width="${2 * r * S2}" stroke-opacity="0.35"/>
<line x1="${X(L0 + 0.6)}" y1="${Y(L0 + 0.6)}" x2="${X(L1)}" y2="${Y(L1)}" stroke="#b33" stroke-width="0.8" stroke-dasharray="4 2"/>
<text x="${X(0.75 + APRON_T) + 4}" y="${Y(reach) + 14}" font-size="9" fill="#b33">red: 5/16" hanger bolt (corner block),</text>
<text x="${X(0.75 + APRON_T) + 4}" y="${Y(reach) + 26}" font-size="9" fill="#b33">${mmT(clear)} clear of the nearest Domino mortise</text>`;
      }
      // Elevation of the apron end: the Domino centres from the top edge
      const hmm = t.apron * 25.4, pitch = dm.w + 10, n = 2 * dm.w + 10 + 16 <= hmm ? 2 : 1;
      const cs = n === 2 ? [hmm / 2 - pitch / 2, hmm / 2 + pitch / 2] : [hmm / 2];
      const ex = W2 + 10, E = 40 / 25.4 * 1.6, eS = 1.6;
      const b2e = `<rect x="${ex}" y="${oy2}" width="${APRON_T * 25.4 * eS}" height="${hmm * eS}" fill="#f6efe3" stroke="#222"/>
${cs.map((c) => `<rect x="${ex + (APRON_T * 25.4 - dm.t) / 2 * eS}" y="${oy2 + (c - dm.w / 2) * eS}" width="${dm.t * eS}" height="${dm.w * eS}" rx="3" fill="#7aa6d6" stroke="#1d4f86"/>`).join('')}
${cs.map((c, i) => `${ext(ex + APRON_T * 25.4 * eS, oy2 + c * eS, ex + APRON_T * 25.4 * eS + 30 + i * 30, oy2 + c * eS)}${dim(ex + APRON_T * 25.4 * eS + 26 + i * 30, oy2, ex + APRON_T * 25.4 * eS + 26 + i * 30, oy2 + c * eS, `${c.toFixed(1)}`, 4, 3, 'start')}`).join('')}
<text x="${ex}" y="${oy2 - 26}" font-size="9">Apron end, both aprons alike</text><text x="${ex}" y="${oy2 - 14}" font-size="9">(mm from the top edge)</text>`;
      void E;
      out.push({ title: `Both aprons into the leg: ${n} Festool Domino${n > 1 ? 's' : ''} ${dm.t} × ${dm.length} per end, ${dm.leg} mm in the leg / ${dm.rail} mm in the apron (plan section and apron end)`, svg: svgOf(W2 + 10 + 150, H2, b2 + b2e), note: e.joints.find((j) => /Apron, long side into the legs/.test(j.label))?.detail ?? '' });
      // The centre stretcher of an H into an end stretcher, dimensioned
      const cj = e.joints.find((j) => /Stretcher, center into the end stretchers/.test(j.label));
      const es = parts.find((p) => p.name === 'Stretcher, end'), csP = parts.find((p) => p.name === 'Stretcher, center');
      const cm = cj && es && csP ? dominoFor(csP.thick, es.thick - 0.25 + 1 / 32) : null;
      if (cj && es && csP && cm) {
        const S3 = 110, ht = es.thick, ct = csP.thick, d3 = cm.leg / 25.4, r3 = cm.rail / 25.4, t3 = cm.t / 25.4, run = 2.2;
        const X3 = (v: number) => 60 + v * S3, Y3 = (v: number) => 50 + v * S3;
        const W3 = Math.ceil(X3(ht + run) + 30), H3 = Math.ceil(Y3(2) + 50);
        const cy = 1;
        const b3 = `<rect x="${X3(0)}" y="${Y3(0)}" width="${ht * S3}" height="${2 * S3}" fill="#efe4d0" stroke="#222"/>
<rect x="${X3(ht)}" y="${Y3(cy - ct / 2)}" width="${run * S3}" height="${ct * S3}" fill="#f6efe3" stroke="#222"/>
<rect x="${X3(ht - d3)}" y="${Y3(cy - t3 / 2)}" width="${(d3 + r3) * S3}" height="${t3 * S3}" rx="2" fill="#d8c3a0" stroke="#222"/>
<text x="${X3(0)}" y="${Y3(0) - 26}" font-size="9">End stretcher ${fi(ht)} thick (outside face at left)</text>
<text x="${X3(ht) + 6}" y="${Y3(cy - ct / 2) - 4}" font-size="9">centre stretcher ${fi(ct)}</text>
${dim(X3(0), Y3(0) - 10, X3(ht), Y3(0) - 10, fi(ht))}
${ext(X3(ht - d3), Y3(cy - t3 / 2), X3(ht - d3), Y3(2) + 18)}${ext(X3(ht), Y3(cy + ct / 2), X3(ht), Y3(2) + 18)}${ext(X3(ht + r3), Y3(cy + t3 / 2), X3(ht + r3), Y3(2) + 18)}${ext(X3(0), Y3(2), X3(0), Y3(2) + 18)}
${dim(X3(0), Y3(2) + 14, X3(ht - d3), Y3(2) + 14, `${((ht - d3) * 25.4).toFixed(1)} mm left`, 0, 12)}${dim(X3(ht - d3), Y3(2) + 14, X3(ht), Y3(2) + 14, `${cm.leg} mm`, 0, 12)}${dim(X3(ht), Y3(2) + 14, X3(ht + r3), Y3(2) + 14, `${cm.rail} mm`, 0, 12)}
${dim(X3(ht + r3 + 0.3), Y3(cy - t3 / 2), X3(ht + r3 + 0.3), Y3(cy + t3 / 2), `${cm.t} mm, centred`, 4, 3, 'start')}`;
        out.push({ title: `Centre stretcher into each end stretcher: Festool Domino ${cm.t} × ${cm.length}, ${cm.leg} mm in the end stretcher / ${cm.rail} mm in the centre stretcher (plan section)`, svg: svgOf(W3, H3, b3), note: cj.detail });
      }
      // Every Domino joint on the piece, so the sizes and settings can't be mixed up
      const rows = e.joints.filter((j) => j.kind === 'loose-tenon').map((j) => {
        const m = /(\d+) Festool Dominos? (\d+) × (\d+) per end.*?: (\d+) mm deep in the ([^(]+?) \(tight setting\), (\d+) mm in the rail end/.exec(j.detail);
        return m ? { label: j.label, n: m[1], size: `${m[2]} × ${m[3]}`, host: `${m[4]} mm`, hostName: m[5], rail: `${m[6]} mm`, count: j.count } : null;
      }).filter((x): x is NonNullable<typeof x> => !!x);
      if (rows.length) {
        const W4 = 640, H4 = 40 + 18 * rows.length;
        const cols = [10, 250, 320, 400, 520, 590];
        const head = ['Joint', 'Domino', 'Per end', 'Depth in the host', 'In the rail', 'Total'];
        const b4 = `${head.map((h, i) => `<text x="${cols[i]}" y="20" font-weight="700">${h}</text>`).join('')}<line x1="8" y1="26" x2="${W4 - 8}" y2="26" stroke="#222"/>
${rows.map((r, k) => [r.label, r.size, r.n, `${r.host} (${r.hostName})`, r.rail, String(r.count)].map((v, i) => `<text x="${cols[i]}" y="${42 + 18 * k}">${v}</text>`).join('')).join('')}`;
        out.push({ title: 'Domino schedule (DF 500): every loose-tenon joint, its Domino and its depth settings', svg: svgOf(W4, H4, b4), note: 'Host depth on the tight setting; rail depth on the middle setting.' });
      }
    }
  }
  if (!t.metal) {
    const a = t.topAttach ?? 'buttons';
    const w = 520, h = 30 + (t.top || 1) * 64 + 64 * 1.6 + 70;
    const top = `<rect x="10" y="30" width="500" height="${(t.top || 1) * 64}" fill="#efe4d0" stroke="#222"/><text x="14" y="24" font-size="9">top ${fi(t.top || 1)}</text>`;
    const apron = `<rect x="60" y="${30 + (t.top || 1) * 64}" width="${APRON_T * 64}" height="${64 * 1.6}" fill="#f6efe3" stroke="#222"/><text x="12" y="${30 + (t.top || 1) * 64 + 64 * 1.5}" font-size="9">apron ${fi(APRON_T)}</text>`;
    const bf = e.movement.button ?? buttonFit(e.movement.top, APRON_T);
    const K = 64, T0 = t.top || 1, ax = 60, ay = 30 + T0 * K, face = ax + APRON_T * K;
    const bx = (v: number) => face + v * K, by = (v: number) => ay + v * K;
    const ins = bf.grooveD - bf.gap.dry;
    const dimH = (x1: number, x2: number, y: number, label: string) => `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#333" stroke-width="0.7"/><line x1="${x1}" y1="${y - 4}" x2="${x1}" y2="${y + 4}" stroke="#333" stroke-width="0.7"/><line x1="${x2}" y1="${y - 4}" x2="${x2}" y2="${y + 4}" stroke="#333" stroke-width="0.7"/><text x="${(x1 + x2) / 2}" y="${y - 4}" text-anchor="middle" font-size="8.5">${label}</text>`;
    const dimV = (x: number, y1: number, y2: number, label: string) => `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="#333" stroke-width="0.7"/><line x1="${x - 4}" y1="${y1}" x2="${x + 4}" y2="${y1}" stroke="#333" stroke-width="0.7"/><line x1="${x - 4}" y1="${y2}" x2="${x + 4}" y2="${y2}" stroke="#333" stroke-width="0.7"/><text x="${x - 5}" y="${(y1 + y2) / 2 + 3}" text-anchor="end" font-size="8.5">${label}</text>`;
    const lines = a === 'buttons-figure8'
      ? [`button 3/4" × 1-1/4" × 2", tongue ${f32(bf.tongueT)} × ${fi(bf.tongueL)}, sitting ${f32(1 / 32)} below the apron top so the screw pulls the top down.`, `End aprons only: ${f32(bf.gap.dry)} at the groove bottom in any season; the top slides along the groove.`, `Groove in the end aprons only. The long aprons take figure-8s (next detail).`]
      : [`button 3/4" × 1-1/4" × 2", tongue ${f32(bf.tongueT)} × ${fi(bf.tongueL)}, sitting ${f32(1 / 32)} below the apron top`, `so the screw pulls the top down. Drawn as set in a heated shop in winter: ${f32(bf.gap.dry)} at the groove bottom;`, `spring/fall ${f32(bf.gap.mid)}, humid summer ${f32(bf.gap.humid)}. Each long edge moves up to ${f32(bf.travel)}; at full summer`, `width the tongue is still at least ${f32(Math.max(0, bf.minEngage))} in the groove.`];
    const noteLines = lines.map((l, n) => `<text x="10" y="${by(1.6) + 14 + 12 * n}" font-size="9">${l}</text>`).join('');
    const fix = a === 'buttons' || a === 'buttons-figure8' ? `<rect x="${bx(-bf.grooveD)}" y="${by(bf.grooveBelow)}" width="${bf.grooveD * K}" height="${bf.grooveW * K}" fill="#fff" stroke="#222"/>
<rect x="${bx(bf.gap.dry)}" y="${by(1 / 32)}" width="${0.75 * K}" height="${0.75 * K}" fill="#d8c3a0" stroke="#222"/><rect x="${bx(-ins)}" y="${by(1 / 32 + bf.tongueFromTop)}" width="${bf.tongueL * K}" height="${bf.tongueT * K}" fill="#d8c3a0" stroke="#222"/><line x1="${bx(bf.gap.dry + 0.4)}" y1="${by(0.75)}" x2="${bx(bf.gap.dry + 0.4)}" y2="${by(-0.6)}" stroke="#222" stroke-width="1.5" stroke-dasharray="3 2"/>
${dimV(ax - 6, by(0), by(bf.grooveBelow), fi(bf.grooveBelow))}${dimV(ax - 6, by(bf.grooveBelow), by(bf.grooveBelow + bf.grooveW), fi(bf.grooveW))}
${dimH(bx(-bf.grooveD), face, by(bf.grooveBelow + bf.grooveW) + 46, `groove ${fi(bf.grooveD)} deep`)}${`<line x1="${bx(-bf.grooveD)}" y1="${by(bf.grooveBelow + bf.grooveW)}" x2="${bx(-bf.grooveD)}" y2="${by(bf.grooveBelow + bf.grooveW) + 50}" stroke="#999" stroke-width="0.5" stroke-dasharray="2 2"/><line x1="${face}" y1="${by(bf.grooveBelow + bf.grooveW)}" x2="${face}" y2="${by(bf.grooveBelow + bf.grooveW) + 50}" stroke="#999" stroke-width="0.5" stroke-dasharray="2 2"/>`}
${dimH(face, bx(bf.gap.dry), by(0.75) + 14, `${f32(bf.gap.dry)} gap`)}
${noteLines}`
      : a === 'figure8' ? `<circle cx="${150 + APRON_T * 20}" cy="${30 + (t.top || 1) * 40 + 4}" r="10" fill="#bbb" stroke="#222"/><text x="200" y="${30 + (t.top || 1) * 40 + 20}">figure-8, recessed</text>`
      : `<path d="M ${150 + APRON_T * 40 - 8} ${30 + (t.top || 1) * 40 + 16} h 30 v -16 h 14" fill="none" stroke="#222" stroke-width="2"/><text x="200" y="${30 + (t.top || 1) * 40 + 30}">Z-clip in a kerf</text>`;
    out.push({ wide: true, title: `Top attachment: ${a === 'buttons' ? 'wood buttons' : a === 'buttons-figure8' ? 'wood buttons on the end aprons' : a === 'figure8' ? 'figure-8 fasteners' : 'Z-clips'} (section through ${a === 'buttons-figure8' ? 'an end' : 'a long'} apron)`, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Helvetica, Arial, sans-serif" font-size="10">${top}${apron}${fix}</svg>`, note: e.movement.note });
    const f8 = e.movement.figure8;
    if (a === 'buttons-figure8' && f8) {
      // Plan, looking down on a long apron's top edge: pivot on the inside edge, arm out past the face, swing between the season limits
      const P = 120, px = 200, py = 125, rad = (d: number) => (d * Math.PI) / 180;
      const armAt = (d: number) => [px + Math.cos(rad(d)) * f8.arm * P, py + Math.sin(rad(d)) * f8.arm * P];
      const [lo, hi] = f8.range.dry;
      const arc = (d0: number, d1: number) => { const [x0, y0] = armAt(d0), [x1, y1] = armAt(d1); return `<path d="M ${x0} ${y0} A ${f8.arm * P} ${f8.arm * P} 0 0 1 ${x1} ${y1}" fill="none" stroke="#b33" stroke-dasharray="3 2"/>`; };
      const [ax2, ay2] = armAt(f8.set.dry);
      const svgF = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 290" width="620" height="290" font-family="Helvetica, Arial, sans-serif" font-size="9">
<rect x="20" y="${py - APRON_T * P}" width="420" height="${APRON_T * P}" fill="#f6efe3" stroke="#222"/><text x="24" y="${py - APRON_T * P - 4}">long apron ${fi(APRON_T)} (top edge, plan); inside face along the bottom line</text>
<path d="M ${px - f8.recess / 2 * P} ${py} A ${f8.recess / 2 * P} ${f8.recess / 2 * P} 0 0 1 ${px + f8.recess / 2 * P} ${py}" fill="#fff" stroke="#222"/>
<line x1="${px}" y1="${py}" x2="${ax2}" y2="${ay2}" stroke="#555" stroke-width="7" stroke-linecap="round"/><circle cx="${px}" cy="${py}" r="3" fill="#222"/><circle cx="${ax2}" cy="${ay2}" r="3" fill="#222"/>
${arc(lo, hi)}<line x1="${px}" y1="${py}" x2="${armAt(lo)[0]}" y2="${armAt(lo)[1]}" stroke="#b33" stroke-width="0.6"/>
<text x="${px - 150}" y="${py + 16}">${fi(f8.recess)} recess, centred on the inside edge</text>
<text x="${ax2 + 8}" y="${ay2 + 4}">screw up into the top</text><text x="${px + 8}" y="${py - 6}">screw into the apron (pivot)</text>
<text x="${armAt(lo)[0] + 10}" y="${armAt(lo)[1] + 4}" fill="#b33">${Math.round(lo)}° at full summer width</text>
<text x="20" y="${py + 110}">Drawn as set in a heated shop in winter: arm at ${f8.set.dry}° to the apron. Spring or fall ${f8.set.mid}°, humid summer ${f8.set.humid}°.</text>
<text x="20" y="${py + 122}">Each long edge moves up to ${f32(f8.travel)}; the arm (screw centres at least ${fi(f8.arm)} apart) swings to follow it,</text><text x="20" y="${py + 134}">and its large lobe stays clear of the apron.</text>
<text x="20" y="${py + 146}">Toward the table's centre is down the page. The recess can be bored after the base is glued up.</text></svg>`;
      out.push({ wide: true, title: 'Top attachment: figure-8 fasteners on the long aprons (plan)', svg: svgF, note: '' });
    }
  }
  if (t.breadboard) {
    const w = 320, h = 140;
    out.push({ title: 'Breadboard end (plan, the end of the top)', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Helvetica, Arial, sans-serif" font-size="10"><rect x="20" y="30" width="200" height="80" fill="#efe4d0" stroke="#222"/><rect x="220" y="20" width="40" height="100" fill="#f6efe3" stroke="#222"/>${[35, 70, 105].map((y, i) => `<rect x="205" y="${y - 6}" width="45" height="12" fill="#d8c3a0" stroke="#222"/><ellipse cx="240" cy="${y}" rx="${i === 1 ? 3 : 7}" ry="3" fill="#fff" stroke="#222"/>`).join('')}<text x="20" y="${h - 8}">Glued at the center tenon only; outer pegs in holes elongated ${fi(e.movement.slot)} each way</text></svg>`, note: e.joints.find((j) => j.kind === 'breadboard')?.detail ?? '' });
  }
  return out;
}

/** The whole engineering set as one document. */
/** The components with the rough blanks the job's solid-stock plan mills them from: the same numbers as the milling list. */
function millingTable(e: Engineering, reqs: SolidRequirement[]): string {
  const rows = e.components.map((c) => {
    const r = reqs.find((x) => x.name === c.name);
    if (!r) return `<tr><td>${esc(c.name)}</td><td class="num">${c.qty}</td><td class="num">${fi(c.finished.l)} × ${fi(c.finished.w)} × ${fi(c.finished.t)}</td><td colspan="2" class="warn">not in the solid-stock plan</td><td>${esc(c.grain)}</td><td>${c.joints.join(', ')}</td></tr>`;
    const w = r.glueUp ? r.glueUp.stripWidth : r.rough.w;
    const made = [r.lamination ? `laminate ${r.lamination.layers} layers` : '', r.glueUp ? `glue up ${r.glueUp.strips} strips` : ''].filter(Boolean).join('; ') || 'rip from one board';
    return `<tr><td>${esc(c.name)}${c.note ? `<br><span class="muted">${esc(c.note)}</span>` : ''}</td><td class="num">${c.qty}</td><td class="num">${f32(r.finished.l)} × ${f32(r.finished.w)} × ${f32(r.finished.t)}</td><td class="num">${f32(r.rough.l)} × ${f32(w)} × ${f32(r.stockT)}</td><td>${esc(made)}</td><td>${esc(c.grain)}</td><td>${c.joints.join(', ')}</td></tr>`;
  }).join('');
  return `<table><tr><th>Part</th><th class="num">Qty</th><th class="num">Finished L × W × T</th><th class="num">Rough blank L × W × T</th><th>Made</th><th>Grain</th><th>Joints</th></tr>${rows}</table><p>Rough blanks are the job's solid-stock plan, the same as the milling list: the stock thickness is what each blank is planed from; a glued-up or laminated part lists one strip or layer.</p>`;
}

/** `milling`: this piece's parts from the job's solid-stock plan; when given, the rough sizes are the plan's (one source with the milling list). */
export function engineeringHtml(t: DiningTable, who: { company: string[]; job: string; client?: string; disclaimer?: string; milling?: SolidRequirement[] }): string {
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
    t.topAttach === 'buttons-figure8' ? 'Cut the groove for the buttons in the end aprons before glue-up; the figure-8 recesses in the long aprons can wait until after.' : `Cut the ${t.topAttach === 'figure8' ? 'figure-8 recesses' : t.topAttach === 'zclips' ? 'kerf for the Z-clips' : 'groove for the buttons'} in the aprons before glue-up.`,
    'Glue up the ends first (two legs and an end apron), check square and flat, then join them with the long aprons and stretchers.',
    'Glue up the top; flatten; cut to size; rout the edge.' + (t.breadboard ? ' Fit the breadboard ends: glue the center tenon only, peg the outer ones through elongated holes.' : ''),
    'Sand and finish the base and the top separately; finish both faces of the top alike.',
    e.movement.figure8 ? `Fix the top with one screw at the middle of each end apron; buttons on the end aprons, then the figure-8s on the long aprons set by the season: see the attachment details.` : e.movement.button ? `Fix the top with one screw at the middle of each end apron, then set the buttons as in J4 (gap at the groove bottom by the season): see the attachment detail.` : `Fasten the top so it can move (${fi(e.movement.slot)}): see the attachment detail.`,
  ];
  const sec = (title: string, inner: string) => `<section><h2>${esc(title)}</h2>${inner}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(t.name)}: engineering set</title><style>@page{size:letter;margin:0.5in}
body{font:12px/1.45 -apple-system,system-ui,Helvetica,Arial,sans-serif;color:#1d1d1d;max-width:1050px;margin:0 auto;padding:18px}
h1{font-size:22px;margin:0}h2{font-size:15px;border-bottom:1px solid #bbb;margin:22px 0 8px;padding-bottom:3px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e2e2e2;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f4f4f2}
.num{text-align:right;white-space:nowrap}.warn{color:#8a3b12}.muted{color:#666}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:12px}
figure{margin:0}figcaption{font-weight:600;margin-bottom:4px}.views svg{width:100%;height:auto}.grid figure{min-width:0;break-inside:avoid}.grid figure.wide{grid-column:1/-1}.grid svg{max-width:100%;height:auto}
${drawingCss}
@media print{section{break-inside:avoid-page}}
</style></head><body>
<header><p class="muted">${who.company.map(esc).join(' · ')}</p><h1>${esc(t.name)}: engineering set</h1><p>${esc(who.job)}${who.client ? ` · ${esc(who.client)}` : ''} · ${dt(t.length)}" × ${dt(t.width)}" × ${dt(t.height)}" · ${esc(t.species)}</p><p class="muted">${esc(e.note)}</p>${who.disclaimer ? `<p class="muted">${esc(who.disclaimer)}</p>` : ''}</header>
${sec('Overall: plan, side, end, edge section', `<div class="views"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10.5 7.4" class="dwg">${overall.svg}</svg></div>`)}
${sec('Exploded', `<div class="views"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 7" class="dwg">${iso}</svg></div>`)}
${sec('Components: finished and rough', who.milling ? millingTable(e, who.milling) : `<table><tr><th>Part</th><th class="num">Qty</th><th class="num">Finished L × W × T</th><th class="num">Rough L × W</th><th>Stock (rule of thumb)</th><th class="num">BF each</th><th>Grain</th><th>Joints</th></tr>${e.components.map((c) => `<tr><td>${esc(c.name)}${c.note ? `<br><span class="muted">${esc(c.note)}</span>` : ''}</td><td class="num">${c.qty}</td><td class="num">${fi(c.finished.l)} × ${fi(c.finished.w)} × ${fi(c.finished.t)}</td><td class="num">${fi(c.rough.l)} × ${fi(c.rough.w)}</td><td>${esc(c.rough.nominal)}</td><td class="num">${c.bfEach.toFixed(2)}</td><td>${esc(c.grain)}</td><td>${c.joints.join(', ')}</td></tr>`).join('')}</table><p>Board feet: ${e.bf.finished} finished, ${e.bf.rough} rough. Rough sizes allow 1" in length and 1/4" in width for milling. The Stock column is a rule of thumb for this piece alone: <b>buy from the job’s solid stock list</b>, which plans every board against the yard’s thicknesses and widths and says which parts are laminated and from what.</p>`)}
${sec('Component drawings', `<div class="grid">${outlines.map((o) => `<figure><figcaption>${esc(o.name)} × ${o.qty}, ${fi(o.thick)} thick</figcaption>${componentSvg(o)}</figure>`).join('')}</div><p class="muted">Dashed: mortises. These outlines are also in the DXF for a CNC.</p>`)}
${sec('Joinery details', `<div class="grid">${joineryDetails(t, e).map((d) => `<figure${d.wide ? ' class="wide"' : ''}><figcaption>${esc(d.title)}</figcaption>${d.svg}<p class="muted">${esc(d.note)}</p></figure>`).join('')}</div><table><tr><th>Joint</th><th>Detail</th><th class="num">Count</th><th class="num">Fit</th></tr>${e.joints.map((j) => `<tr><td>${j.id}: ${esc(j.label)}</td><td>${esc(j.detail)}</td><td class="num">${j.count}</td><td class="num">${j.clearance < 0.05 ? `${j.clearance.toFixed(3)}"` : fi(j.clearance)}</td></tr>`).join('')}</table>`)}
${sec('Hardware schedule', `<table><tr><th>Item</th><th class="num">Qty</th><th>Spec</th><th>For</th></tr>${e.fasteners.map((f) => `<tr><td>${esc(f.name)}</td><td class="num">${f.qty}</td><td>${esc(f.spec)}</td><td>${esc(f.for)}</td></tr>`).join('')}</table>`)}
${sec('Wood movement', `<p>${esc(e.movement.note)}</p>${panel ? `<p>Solid shelf panel: about ${fi(panel.movement)} of movement; leave ${fi(panel.eachSide)} each side.</p>` : ''}`)}
${sec('Assembly', `<ol>${assembly.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`)}
${sec('Checks', e.checks.length ? `<ul>${e.checks.map((c) => `<li class="warn">${esc(c)}</li>`).join('')}</ul>` : '<p>No geometry concerns found.</p>' + `<p class="muted">${esc(e.note)}</p>`)}
${sec('Labor (engineering estimate)', `<table>${e.minutes.map((m) => `<tr><td>${esc(m.label)}</td><td class="num">${(m.minutes / 60).toFixed(1)} h</td></tr>`).join('')}<tr><th>Base, joinery and top attachment</th><th class="num">${e.hours.toFixed(1)} h</th></tr><tr><td class="muted">The shop’s standards for the same work</td><td class="num muted">${e.standardsHours.toFixed(1)} h</td></tr></table><p class="muted">The price uses the shop’s standards unless this piece is set to price from its joinery.</p>`)}
</body></html>`;
}
