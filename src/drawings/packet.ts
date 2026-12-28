// The shop packet and the cut lists, two documents to print or save as a PDF. The packet: the shop
// drawing set, a face frame assembly sheet for each different face frame, and the job materials.
// The cut lists, always on 8-1/2 x 11: the plywood cut diagrams (one sheet per sheet of plywood,
// every part numbered), the face frame and solid stock cut list (rip widths, boards, crosscuts), and
// last the part labels on letter label sheets, numbered to match the cut diagrams.
import type { Cabinet, Project } from '../model/types';
import { fmt } from '../units';
import { cutStock, defaultCutlist, optimizerParts } from '../model/cutlist';
import { optimize, type MaterialResult, type SheetLayout } from '../model/optimizer';
import { boardsToBuy, feetOf, jobSolidStock } from '../model/solidStockUse';
import type { SolidStockPlan } from '../model/solidStock';
import { boardSvg, clearNeeds, cutSequence } from '../model/solidStockReport';
import { labelPages, partLabels, type LabelFormat } from './labels';
import { drawingsOf, packetSheet, sheetArea, sheetCss, sheetEsc as esc, sheetHtml as html, shopGroups, shopSet, type DrawingSettings, type Sheet, papers } from './sheets';
import { faceFrameView, partRows, partsOf } from './views';
import { inView, scaleName, type Frame } from './draw';
import { eff } from '../model/parts';
import { moldingOrder, moldLabel, profileLabel } from '../model/moldings';
import { hardwareOrder } from '../model/hardware';

const num = (sheets: Sheet[], pre = 'S') => `${pre}${sheets.length + 1}`;

/* ---------- Plywood cut diagrams ---------- */

/** Soft fills for the cut diagrams: one per part size, distinct side by side and readable in grey. */
const SIZE_FILLS = ['#f4c7c3', '#c6e2d0', '#c9d7f0', '#f6e2b3', '#e0cdee', '#cde8ec', '#f3d1e3', '#dfe8c2', '#f0d5bf', '#d3d3e8', '#e8e2cf', '#c2e0e0'];
/** A piece's size key: same length, width and grain direction share a colour across every sheet of a material. */
const sizeKey = (pl: SheetLayout['placed'][number]) => `${fmt(pl.part.length)}|${fmt(pl.part.width)}|${pl.part.grain ? 'g' : ''}`;
/** Rough width of a line of text on paper, for fitting labels inside a piece. */
const textW = (t: string, fs: number) => t.length * fs * 0.56;

/**
 * One sheet of plywood drawn to scale: every piece coloured by its size, with its part number and its
 * length × width (along the grain first) printed on it, grain marked, offcuts shaded with their sizes.
 */
function layoutSvg(sh: SheetLayout, f: Frame, fill: (pl: SheetLayout['placed'][number]) => string = () => '#f6f3ea'): string {
  const { length: L, width: W } = sh.stock;
  const k = Math.min(f.w / L, f.h / W);
  const ox = f.x + (f.w - L * k) / 2, oy = f.y;
  const X = (x: number) => ox + x * k, Y = (y: number) => oy + y * k;
  const out: string[] = [`<rect x="${X(0)}" y="${Y(0)}" width="${L * k}" height="${W * k}" fill="#fff" stroke="#000" stroke-width="0.02"/>`];
  for (const o of sh.offcuts) {
    out.push(`<rect x="${X(o.x)}" y="${Y(o.y)}" width="${o.l * k}" height="${o.w * k}" fill="#ecebe8" stroke="#999" stroke-width="0.006"/>`);
    const t = `${fmt(o.l)} × ${fmt(o.w)}`, w = o.l * k, h = o.w * k, ofs = 0.075;
    if (w > textW(t, ofs) + 0.06 && h > ofs * 1.6) out.push(`<text x="${X(o.x + o.l / 2)}" y="${Y(o.y + o.w / 2) + ofs * 0.35}" font-size="${ofs}" fill="#777" font-style="italic" text-anchor="middle">${esc(t)}</text>`);
    else if (h > textW(t, ofs) + 0.06 && w > ofs * 1.6) { const cx = X(o.x + o.l / 2) + ofs * 0.35, cy = Y(o.y + o.w / 2); out.push(`<text x="${cx}" y="${cy}" font-size="${ofs}" fill="#777" font-style="italic" text-anchor="middle" transform="rotate(-90 ${cx} ${cy})">${esc(t)}</text>`); }
  }
  for (const p of sh.placed) {
    out.push(`<rect x="${X(p.x)}" y="${Y(p.y)}" width="${p.l * k}" height="${p.w * k}" fill="${fill(p)}" stroke="#000" stroke-width="0.012"/>`);
    const pid = (p.part as { pid?: string }).pid ?? String(p.n);
    const dim = `${fmt(p.part.length)} × ${fmt(p.part.width)}`;
    const w = p.l * k, h = p.w * k, cx = X(p.x + p.l / 2), cy = Y(p.y + p.w / 2);
    // Turned on its side when the piece is tall and narrow on the page
    const tall = h > w * 1.4;
    const a = tall ? h : w, b = tall ? w : h;
    const rot = (x: number, y: number) => (tall ? ` transform="rotate(-90 ${cx} ${cy})"` : '') + ` x="${x}" y="${y}"`;
    let fs = Math.min(0.13, b * 0.3);
    const two = () => textW(pid, fs) <= a - 0.06 && textW(dim, fs * 0.85) <= a - 0.06 && b >= fs * 2.3;
    while (fs > 0.05 && !two()) fs -= 0.005;
    // A narrow strip reads better as one larger line than two tiny ones
    const oneLine = `${pid}  ${dim}`;
    const oneFs = Math.min(0.1, b * 0.7, (a - 0.06) / (oneLine.length * 0.56));
    if (two() && !(fs < 0.075 && oneFs > fs * 1.15)) {
      out.push(`<text${rot(cx, cy - fs * 0.15)} font-size="${fs}" font-weight="700" text-anchor="middle">${esc(pid)}</text>`);
      out.push(`<text${rot(cx, cy + fs * 0.95)} font-size="${fs * 0.85}" text-anchor="middle">${esc(dim)}</text>`);
    } else {
      // One line: the number and the size, else as much as fits (the table beside it has the rest)
      const one = `${pid}  ${dim}`;
      let f1 = Math.min(0.1, b * 0.7);
      while (f1 > 0.045 && textW(one, f1) > a - 0.04) f1 -= 0.005;
      const t = textW(one, f1) <= a - 0.04 ? one : pid;
      if (t === pid) { f1 = Math.min(0.1, b * 0.7); while (f1 > 0.045 && textW(pid, f1) > a - 0.04) f1 -= 0.005; }
      out.push(`<text${rot(cx, cy + f1 * 0.35)} font-size="${f1}" font-weight="700" text-anchor="middle">${esc(t)}</text>`);
    }
    // Grain runs along the sheet's length unless the part was turned
    if (p.part.grain && w > 0.45 && h > 0.2) {
      const gy = Y(p.y + p.w) - 0.05;
      out.push(p.rotated
        ? `<line x1="${X(p.x) + 0.05}" y1="${Y(p.y) + 0.06}" x2="${X(p.x) + 0.05}" y2="${Math.min(gy, Y(p.y) + 0.35)}" stroke="#555" stroke-width="0.01"/>`
        : `<line x1="${X(p.x) + 0.06}" y1="${gy}" x2="${Math.min(X(p.x + p.l) - 0.05, X(p.x) + 0.4)}" y2="${gy}" stroke="#555" stroke-width="0.01"/>`);
    }
  }
  // The sheet's size along its edges
  out.push(`<text x="${X(L / 2)}" y="${Y(W) + 0.16}" font-size="0.09" text-anchor="middle">${fmt(L)} (grain this way →)</text>`);
  out.push(`<text x="${X(0) - 0.08}" y="${Y(W / 2)}" font-size="0.09" text-anchor="middle" transform="rotate(-90 ${X(0) - 0.08} ${Y(W / 2)})">${fmt(W)}</text>`);
  return out.join('');
}

function cutSheets(p: Project, s: DrawingSettings, sheets: Sheet[], results: MaterialResult[], pre = 'S'): Sheet[] {
  const A = sheetArea(s.paper);
  const out: Sheet[] = [];
  const fs = s.paper === 'tabloid' ? 0.085 : 0.09;
  for (const m of results) {
    // One colour per part size across all of this material's sheets
    const keys = [...new Set(m.sheets.flatMap((sh) => sh.placed.map(sizeKey)))];
    const fill = (pl: SheetLayout['placed'][number]) => SIZE_FILLS[keys.indexOf(sizeKey(pl)) % SIZE_FILLS.length];
    m.sheets.forEach((sh, i) => {
      // The sheet across the page, as large as it goes; the parts table under it
      const drawH = Math.min(A.h * 0.6, (A.w - 0.3) * sh.stock.width / sh.stock.length);
      const draw: Frame = { x: A.x + 0.2, y: A.y + 0.45, w: A.w - 0.3, h: drawH };
      const rows = [...sh.placed].sort((a, b) => a.n - b.n).map((pl) => {
        const d = pl.part as typeof pl.part & { cabinet?: string; name?: string; note?: string };
        const what = d.cabinet ? `<b>${esc(d.cabinet)}</b> ${esc(d.name ?? '')}` : esc(pl.part.label);
        const extra = [pl.part.grain ? 'grain' : '', pl.part.band ? `band ${pl.part.band === 1 ? 'front edge' : 'both long edges'}` : '', pl.rotated ? 'turned' : ''].filter(Boolean).join(', ');
        const pid = (pl.part as { pid?: string }).pid;
        return `<tr><td style="background:${fill(pl)};width:0.12in"></td><td><b>${esc(pid ?? String(pl.n))}</b></td><td>${what}</td><td>${fmt(pl.part.length)} × ${fmt(pl.part.width)}</td><td>${esc(extra)}</td></tr>`;
      });
      const yieldPct = Math.round((100 * sh.usedArea) / (sh.stock.length * sh.stock.width));
      const head = `<h2>${esc(m.material)}: sheet ${i + 1} of ${m.sheets.length}</h2><p>${esc(sh.stock.label)}, ${fmt(sh.stock.length)} × ${fmt(sh.stock.width)}; ${sh.placed.length} parts, ${yieldPct}% used.</p>`;
      const half = Math.ceil(rows.length / 2);
      const tbl = (r: string[]) => `<table class="parts"><thead><tr><th></th><th>Part no.</th><th>Part</th><th>Length × width</th><th></th></tr></thead><tbody>${r.join('')}</tbody></table>`;
      const legendY = draw.y + drawH + 0.3;
      const legend = html({ x: A.x, y: legendY, w: A.w, h: A.y + A.h - legendY }, `<div style="display:flex;gap:0.15in;align-items:flex-start"><div style="flex:1">${tbl(rows.slice(0, half))}</div><div style="flex:1">${rows.length > 1 ? tbl(rows.slice(half)) : ''}</div></div>
        <p class="small">Length is along the grain, and is the first size printed on each piece. The same colour is the same size on every sheet of this material. Rip the full-length strips first, crosscut, then rip to width. Put each part’s label on it as it comes off the saw (labels at the back of this set, numbered the same). Grey areas are offcuts, with their sizes.</p>`, fs * 0.92);
      out.push(packetSheet(p, s, num([...sheets, ...out], pre), `Cut diagram: ${m.material}, sheet ${i + 1}`, 'As shown', html({ x: A.x, y: A.y, w: A.w, h: 0.45 }, head, fs) + layoutSvg(sh, draw, fill) + legend));
    });
    if (m.unplaced.length) {
      out.push(packetSheet(p, s, num([...sheets, ...out], pre), `Cut diagram: ${m.material}, won’t fit`, 'No scale', html({ x: A.x, y: A.y, w: A.w, h: A.h },
        `<h2>${esc(m.material)}: parts that don’t fit any stock sheet</h2><ul>${m.unplaced.map((u) => `<li>${esc(u.label)}: ${fmt(u.length)} × ${fmt(u.width)}</li>`).join('')}</ul><p>Add longer stock in Shop › Cut lists, or turn grain off for these parts.</p>`, fs)));
    }
  }
  return out;
}

/* ---------- Face frame and solid stock cut list ---------- */

/** A board's cutting diagram for paper: plain fills (no theme variables), as wide as the column. */
function boardSvgPrint(svg: string): string {
  const paint: Record<string, string> = {
    part: 'fill="#dbe7f5" stroke="#3d6fa8" stroke-width=".8"', offcut: 'fill="#d8efd9" stroke="#3f8a46" stroke-width=".6" stroke-dasharray="3 2"',
    waste: 'fill="#f1f1f1" stroke="#1d1d1f" stroke-width=".8"', trim: 'fill="#c9c9c9"', lbl: 'font-size="9" fill="#1d1d1f"', grain: 'stroke="#5f6368" fill="none" stroke-width="1"',
  };
  return svg.replace(/class="(\w+)"/g, (m, c: string) => paint[c] ?? m).replace(/^<svg ([^>]*?) width="[\d.]+" height="[\d.]+"/, '<svg $1 style="width:100%;height:auto;display:block"');
}

/**
 * The solid stock cut list (CS-663): what to buy, board by board over every width the supplier stocks,
 * then each board's cutting diagram and the order to cut it. One plan for every species on the job.
 */
/** `given`: a plan other than the job's own (cut from boards already bought), with its own first-page title and intro. */
function solidCutSheets(p: Project, s: DrawingSettings, sheets: Sheet[], pre = 'S', given?: { plan: SolidStockPlan; title: string; intro: string }): Sheet[] {
  const plan = given?.plan ?? jobSolidStock(p);
  const title = given?.title ?? 'Solid stock: what to buy';
  const boards = plan.groups.flatMap((g) => g.boards);
  if (!boards.length) return [];
  const A = sheetArea(s.paper);
  const fs = s.paper === 'tabloid' ? 0.085 : 0.09;
  const out: Sheet[] = [];
  const st = plan.settings;
  const buy = (given ? plan.optimized : plan.purchase).map((l) => `<tr><td>${esc(l.species)}</td><td>${esc(l.size)}${l.kind === 'inventory' ? (given ? '' : ' (in the shop)') : l.kind === 'rough' ? ' (rough)' : ''}</td><td>${feetOf(l.l)}</td><td><b>${l.count}</b></td><td>${Math.round(l.lf)}</td><td>${l.bf.toFixed(1)}</td></tr>`).join('');
  const t = plan.totals.purchase;
  const spares = plan.spares.reduce((n, l) => n + l.count, 0);
  const warn = [...plan.unmakeable.map((u) => `${u.label}: ${u.why}`), ...plan.warnings].map((w) => `<li>${esc(w)}</li>`).join('');
  const first = num([...sheets, ...out], pre);
  out.push(packetSheet(p, s, first, title, 'No scale', html({ x: A.x, y: A.y, w: A.w, h: A.h }, `<h2>${esc(title)}</h2>
${given ? `<p>${esc(given.intro)}</p>` : `<p>Every solid part on the job (face frames, fillets, tops, caps and the furniture), planned board by board over every width the supplier stocks.
${t.boards} boards, ${Math.round(t.lf)} lineal ft, ${t.bf.toFixed(1)} BF (nominal), including ${spares} spare board${spares === 1 ? '' : 's'} for defects; ${Math.round(plan.totals.yield * 100)}% of the planned boards' area is used.</p>`}
<table class="parts"><thead><tr><th>Species</th><th>Size</th><th>Length</th><th>Boards</th><th>Lineal ft</th><th>BF</th></tr></thead><tbody>${buy}</tbody></table>
${warn ? `<h3>Check before buying</h3><ul>${warn}</ul>` : ''}
<p class="small">The cutting diagrams follow, one per planned board (spares aren't drawn). Each states the clear width its cuts need and the longest piece on it, so a board that has to be one continuous length is told apart from one shorter boards could supply. Allowances: ${fmt(st.endTrim)} trimmed off each end; rip widths include ${fmt(st.joint)} to joint the sawn edge; furniture parts ${fmt(st.furnitureLengthAllowance)} long, cabinet parts ${fmt(st.lengthAllowance)} long; glue-ups ${fmt(st.panelWidth)} wide and ${fmt(st.panelLength)} long before trimming. This list is for buying and cutting; the quote is worked out separately.</p>`, fs)));
  // Boards, as many to a sheet as fit: each its diagram (as wide as the column) and its cut sequence
  const perLine = A.w / (fs * 0.5);
  const blocks = boards.map((b) => {
    const svg = boardSvg(b, st);
    const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg);
    const ratio = m ? +m[2] / +m[1] : 0.1;
    const seq = cutSequence(b, st);
    const h = fs * 1.8 + A.w * ratio + seq.reduce((n, x) => n + Math.ceil(x.length / perLine), 0) * fs * 1.3 + fs * 1.2;
    const htmlB = `<div style="break-inside:avoid;margin-bottom:${fs * 0.6}in"><p><b>Board ${b.n}</b>: ${esc(b.species)} ${esc(b.size)}, ${feetOf(b.l)}${b.kind === 'inventory' && !given ? ' (shop inventory)' : ''}. <span class="small">${esc(clearNeeds(b, st))}</span></p>${boardSvgPrint(svg)}<ol class="small" style="margin:2px 0 0 14px;padding:0">${seq.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>`;
    return { h, html: htmlB };
  });
  const pages: string[][] = [[]];
  let room = A.h - fs * 3;
  for (const bl of blocks) {
    if (bl.h > room && pages[pages.length - 1].length) { pages.push([]); room = A.h - fs * 3; }
    pages[pages.length - 1].push(bl.html);
    room -= bl.h;
  }
  pages.forEach((pg, i) => out.push(packetSheet(p, s, num([...sheets, ...out], pre), `Solid stock: cutting plan${pages.length > 1 ? ` (${i + 1} of ${pages.length})` : ''}`, 'No scale',
    html({ x: A.x, y: A.y, w: A.w, h: A.h }, `<h2>Solid stock: cutting plan${pages.length > 1 ? ` (${i + 1} of ${pages.length})` : ''}</h2>${pg.join('')}<p class="small">${given ? 'Boards' : 'What to buy'} on ${first}.</p>`, fs))));
  return out;
}

/* ---------- Face frame assembly ---------- */

function ffAssemblySheets(p: Project, s: DrawingSettings, sheets: Sheet[]): Sheet[] {
  const A = sheetArea(s.paper);
  const fs = s.paper === 'tabloid' ? 0.1 : 0.085;
  const out: Sheet[] = [];
  for (const same of shopGroups(p)) {
    const c: Cabinet = same[0];
    const parts = partsOf(p, c).filter((x) => x.material === 'faceframe' && (x.role === 'stile' || x.role === 'rail'));
    if (!parts.length) continue;
    const names = same.map((x) => x.name).join(', ');
    const f: Frame = { x: A.x, y: A.y + 0.1, w: A.w * 0.58, h: A.h - 0.3 };
    const v = inView(`ffa:${c.id}`, `${names} face frame assembly`, () => faceFrameView(p, c, f));
    const st = eff(c, p.settings);
    const rows = partRows(parts).map(({ part, qty }) => `<tr><td>${qty}${same.length > 1 ? ` <span class="small">(${qty * same.length})</span>` : ''}</td><td>${esc(part.name)}</td><td>${fmt(part.length)}</td><td>${fmt(part.width)}</td><td>${esc(part.note ?? '')}</td></tr>`).join('');
    const rails = parts.filter((x) => x.role === 'rail');
    const steps = [
      `Lay the stiles and rails out face up on a flat bench, as drawn. Mark the face, and mark each joint (A–A, B–B…) so they go back the same way.`,
      `Pocket holes on the back of each rail end${c.kind === 'pilaster' ? '' : ''}: two on rails 2" and wider, one on narrower rails. 1-1/4" fine-thread pocket screws in hardwood.`,
      'Glue the end grain lightly, clamp each joint flat across the faces (a face clamp at the joint), and drive the screws. Work from one end to the other.',
      `Check the diagonals: equal within 1/16". Check the frame lies flat. Rail positions are to the bottom of each rail (dimensions at the right of the drawing).`,
      'Sand the joints flush on the face once the glue sets; don’t round over the inside edges of the openings.',
      ...(rails.some((r) => /rabbet/i.test(r.note ?? '')) ? ['Rabbets for panels are cut before assembly; keep them on the back.'] : []),
      `Glue and nail the frame to the case, flush with the outside of the sides${(st.ffOverhang ?? 0) > 0 ? ` (overhanging ${fmt(st.ffOverhang)} each side)` : ''}; set the nails and fill.`,
    ];
    const info = html({ x: A.x + A.w * 0.6, y: A.y, w: A.w * 0.4, h: A.h }, `<h2>${esc(names)}: face frame</h2>${same.length > 1 ? `<p class="big">Make ${same.length}</p>` : ''}
      <p>Face frame ${fmt(st.ffThickness)} ${esc(p.settings.woodSpecies)}; ${fmt(c.width)} wide overall. Drawn from the front.</p>
      <h3>Pieces</h3><table class="parts ffa"><thead><tr><th>Qty</th><th>Piece</th><th>Length</th><th>Width</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table>
      <h3>Assembly</h3><ol>${steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`, fs);
    out.push(packetSheet(p, s, num([...sheets, ...out]), `${names} face frame assembly`, scaleName(v.scale), v.svg + info));
  }
  return out;
}

/* ---------- Job materials: everything to buy or order, in one place ---------- */

function materialsSheet(p: Project, s: DrawingSettings, sheets: Sheet[], results: MaterialResult[]): Sheet {
  const A = sheetArea(s.paper);
  const fs = s.paper === 'tabloid' ? 0.085 : 0.07;
  const data = p.cutlist ?? defaultCutlist(p);
  const parts = optimizerParts(p, data);
  // Sheet goods: sheets per material from the cut diagrams, how much of them the parts use
  const sheetRows = results.map((m) => {
    const used = m.sheets.reduce((t, sh) => t + sh.usedArea, 0), area = m.sheets.reduce((t, sh) => t + sh.stock.length * sh.stock.width, 0);
    const kinds = [...new Set(m.sheets.map((sh) => `${sh.stock.label} ${fmt(sh.stock.length)} × ${fmt(sh.stock.width)}`))].join('; ');
    return `<tr><td><b>${m.sheets.length}</b></td><td>${esc(m.material)}</td><td>${esc(kinds)}</td><td>${area ? Math.round((100 * used) / area) : 0}%${m.unplaced.length ? `; <b>${m.unplaced.length} parts don’t fit</b>` : ''}</td></tr>`;
  }).join('');
  // Edge banding: the banded edges of every part, by material, plus 10% for trimming
  const band = new Map<string, number>();
  for (const x of parts) if (x.band) band.set(x.material, (band.get(x.material) ?? 0) + x.band * x.length);
  const bandRows = [...band.entries()].map(([m, inches]) => `<tr><td>${esc(m)}</td><td><b>${Math.ceil((inches * 1.1) / 12)} ft</b></td><td>${Math.ceil(inches / 12)} ft of edges, plus 10%</td></tr>`).join('');
  // Solid stock, by species: the boards to buy from the cutting plan (every width stocked, spares included)
  const solid: string[] = [];
  const bySp = new Map<string, ReturnType<typeof boardsToBuy>>();
  for (const l of boardsToBuy(jobSolidStock(p))) bySp.set(l.species, [...(bySp.get(l.species) ?? []), l]);
  for (const [sp, ls] of bySp) solid.push(`<tr><td>${esc(sp)}</td><td>${ls.map((l) => `${l.count} × ${esc(l.size)} @ ${feetOf(l.l)}`).join(', ')}</td><td>${Math.round(ls.reduce((t, l) => t + l.bf, 0))} BF</td></tr>`);
  // Mouldings by profile
  const molds = moldingOrder(p).map((l) => `<tr><td>${esc(profileLabel(l.profile))}</td><td>${esc([...new Set(l.kinds.map((k) => moldLabel[k]))].join(', '))}</td><td><b>${Math.ceil(l.feet)} ft</b></td><td>${esc(l.species)}</td></tr>`).join('');
  // Ordered pieces (doors, drawer fronts, boxes, panels) across the job
  const orders = new Map<string, { qty: number; item: string; size: string; spec: string; who: Set<string> }>();
  for (const c of p.cabinets) for (const x of partsOf(p, c)) {
    const o = x.order;
    if (!o) continue;
    const size = `${fmt(o.w)} W × ${fmt(o.h)} H${o.d ? ` × ${fmt(o.d)} D` : ''}`;
    const key = [o.item, size, o.spec].join('|');
    const r = orders.get(key) ?? { qty: 0, item: x.name, size, spec: o.spec ?? '', who: new Set<string>() };
    r.qty++; r.who.add(c.name);
    orders.set(key, r);
  }
  const orderRows = [...orders.values()].map((r) => `<tr><td><b>${r.qty}</b></td><td>${esc(r.item)}</td><td>${esc(r.size)}</td><td>${esc(r.spec)}</td><td>${esc([...r.who].join(', '))}</td></tr>`).join('');
  // Hardware
  const hw = hardwareOrder(p);
  const why = (part: string) => (part === '71B3650' ? ' (Blum’s hinge for inset doors on a face frame, with the 175H5030.21 plate)' : '');
  const hwRows = hw.lines.map((l) => `<tr><td><b>${l.qty}</b></td><td>${esc(l.part.part)}</td><td>${esc(l.part.description + why(l.part.part))}</td></tr>`).join('') + [...hw.problems, ...hw.notes].map((x) => `<tr><td></td><td colspan="2">${esc(x.text)}</td></tr>`).join('');
  const table = (title: string, head: string, rows: string) => (rows ? `<h3>${title}</h3><table class="parts"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>` : '');
  const left = `<h2>Job materials</h2><p class="small">Everything to buy or order for ${esc(p.name)}, from the drawings, cut diagrams and lists in this packet.</p>`
    + table('Sheet goods (from the cut diagrams)', '<th>Sheets</th><th>Material</th><th>Stock</th><th>Used</th>', sheetRows)
    + table('Edge banding', '<th>Material</th><th>Buy</th><th></th>', bandRows)
    + table('Solid stock (boards to buy from the cutting plan, spares included)', '<th>Species</th><th>Boards</th><th>About</th>', solid.join(''))
    + table('Mouldings (lineal feet, waste included)', '<th>Profile</th><th>Used as</th><th>Buy</th><th>Species</th>', molds);
  const right = table('Bought in: doors, drawer fronts, boxes and panels (design sizes; order from the supplier request, which rounds to the supplier grid)', '<th>Qty</th><th>Item</th><th>Size</th><th>Spec</th><th>For</th>', orderRows)
    + table('Hardware', '<th>Qty</th><th>Part</th><th>Description</th>', hwRows);
  return packetSheet(p, s, num(sheets), 'Job materials', 'No scale', html({ x: A.x, y: A.y, w: A.w * 0.48, h: A.h }, left, fs) + html({ x: A.x + A.w * 0.5, y: A.y, w: A.w * 0.5, h: A.h }, right, fs));
}

/* ---------- The packet ---------- */

function optimized(p: Project): MaterialResult[] {
  const data = p.cutlist ?? defaultCutlist(p);
  return optimize(optimizerParts(p, data), cutStock(p, data, undefined, { offcuts: true }), data.options);
}

/** Every sheet in the packet, numbered on from the shop set. The cut lists are their own set (cutListSheets). */
export function packetSheets(p: Project, d = drawingsOf(p)): { sheets: Sheet[]; results: MaterialResult[] } {
  const sheets = shopSet(p, d);
  const results = optimized(p);
  sheets.push(...ffAssemblySheets(p, d, sheets));
  sheets.push(materialsSheet(p, d, sheets, results));
  return { sheets, results };
}

/** The cut lists, always on 8-1/2 × 11 and numbered C1, C2…: plywood cut diagrams, then the face frame and solid stock lists. */
export function cutListSheets(p: Project, d = drawingsOf(p)): { sheets: Sheet[]; results: MaterialResult[]; settings: DrawingSettings } {
  const s: DrawingSettings = { ...d, paper: 'letter' };
  const results = optimized(p);
  const sheets: Sheet[] = [];
  sheets.push(...cutSheets(p, s, sheets, results, 'C'));
  sheets.push(...solidCutSheets(p, s, sheets, 'C'));
  return { sheets, results, settings: s };
}

function documentOf(title: string, paper: DrawingSettings['paper'], heading: string, intro: string, sheets: Sheet[], extraToc = '', extraCss = '', extraBody = ''): string {
  const P = papers[paper];
  const toc = sheets.map((x) => `<tr><td>${esc(x.number)}</td><td>${esc(x.title)}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:${P.w}in ${P.h}in;margin:0}
html,body{margin:0;padding:0;background:#888}
.page{width:${P.w}in;height:${P.h}in;margin:.3in auto;background:#fff;box-shadow:0 2px 12px rgba(0,0,0,.3);overflow:hidden;page-break-after:always;break-after:page}
.toc{padding:.6in;font:11pt/1.4 "Helvetica Neue",Arial,sans-serif;box-sizing:border-box}
.toc table{border-collapse:collapse}.toc td{padding:.05in .25in .05in 0;vertical-align:top}
@media print{html,body{background:#fff}.page{margin:0;box-shadow:none}}
${sheetCss}
.dwg .fo table.ffa td:nth-child(5){white-space:normal}
${extraCss}
</style></head><body>
<div class="page toc"><h1>${esc(heading)}</h1><p>${intro}</p><table>${toc}${extraToc}</table></div>
${sheets.map((x) => `<div class="page">${x.svg}</div>`).join('')}
${extraBody}
</body></html>`;
}

/** The packet as one document: drawings, face frame assembly and job materials, on the drawing paper. */
export function shopPacketDocument(p: Project, opts: { title?: string } = {}): string {
  const d = drawingsOf(p);
  const { sheets } = packetSheets(p, d);
  return documentOf(opts.title ?? `${p.name} - Shop packet`, d.paper, `${p.name}: shop packet`,
    'Drawings, face frame assembly and job materials. The plywood cut diagrams, face frame cut list and part labels are a separate file (Cut lists, on 8-1/2 × 11).', sheets);
}

/** The cut lists as one letter-size document, then the part labels on letter label sheets. */
export function cutListDocument(p: Project, opts: { labels?: LabelFormat; title?: string } = {}): string {
  const { sheets, results } = cutListSheets(p);
  const list = partLabels(results, p.name);
  const labels = labelPages(list, opts.labels ?? '8163');
  return documentOf(opts.title ?? `${p.name} - Cut lists`, 'letter', `${p.name}: cut lists`,
    'Plywood cut diagrams (every part numbered), the face frame and solid stock cut list, then the part labels (print those on Avery label sheets at 100%). Print everything on 8-1/2 × 11 at 100%.',
    sheets, `<tr><td>Labels</td><td>${list.length} part labels, after the last sheet</td></tr>`, labels.css, labels.body);
}

/** For separate production documents: the plywood cut diagrams and the solid stock plan on their own. */
export { cutSheets as plywoodCutSheets, solidCutSheets, optimized as optimizedSheets };
