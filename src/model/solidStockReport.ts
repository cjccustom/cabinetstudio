// The solid-stock plan on paper: a purchasing summary for the lumberyard, the five quantities (A–E)
// side by side, board-by-board cutting diagrams for the shop, and the comparison with the face frame
// calculation used until now (what it recommended, and why it came out higher).
import type { Project } from './types';
import { faceFrameNeeds, faceFramePieces, ffStockOf, otherSpecies, stockFor, type FaceFrameStock } from './faceframe';
import { blanksOf, catalogFor, fmtIn, planFrom, type CutBoard, type SolidStockPlan } from './solidStock';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const money = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ft = (inches: number) => `${+(inches / 12).toFixed(2)}'`;

/** What the face frame calculation used until now recommends, species by species, with any settings changed. */
export interface OriginalLine { species: string; board: string; pieces: number; boardsInPlan: number; byLength: { length: number; count: number }[]; boughtBoards: number; boughtLF: number; buyLF: number; roughLF: number; /** As the calculation priced it (its lineal feet with waste, at the price), and the price a lineal foot. */ cost: number; perLF: number; widerThanBoard: number; thickerThanBoard: number }
/** "9 strips: 8 × 5 1/16" + 1 × 5 1/8"", or "4 strips × 4 9/16"" when they're all one width. */
const stripsText = (g: { strips: number; stripWidth: number; wider?: number }) => g.wider
  ? `${g.strips} strips: ${g.strips - g.wider} × ${fmtIn(g.stripWidth)} + ${g.wider} × ${fmtIn(g.stripWidth + 1 / 16)}`
  : `${g.strips} strips × ${fmtIn(g.stripWidth)}`;

/**
 * What a board has to be, clear of defects, for its cuts: the width across its strips (kerfs included, from the
 * near edge) and the longest piece in one length, which says whether the board must be one continuous length or
 * could be bought as shorter boards.
 */
export function clearNeeds(b: CutBoard, s: SolidStockPlan['settings']): string {
  const items = b.strips.flatMap((st) => st.items);
  if (!items.length) return '';
  const width = Math.max(...items.map((it) => it.y + it.blank.w));
  const longest = Math.max(...items.map((it) => it.blank.l));
  const full = width >= b.w - 1e-6;
  const cont = longest + 2 * s.endTrim;
  const runs = b.strips.map((st) => st.items.reduce((t, it, i) => t + it.blank.l + (i ? s.kerf : 0), 0));
  const run = Math.max(...runs) + 2 * s.endTrim;
  return `Clear width needed: ${fmtIn(width)}${full ? ' (the full width: no wane, checks or snipe at either edge)' : ''}. `
    + `Longest single piece ${fmtIn(longest)}: needs ${fmtIn(cont)} continuous${run > cont + 1e-6 ? `; the rest is end-to-end pieces (${fmtIn(run)} of board in all), which shorter boards could supply` : ''}.`;
}

export function originalMethod(p: Project, change: Partial<FaceFrameStock> = {}, opts: { framing?: boolean } = {}): OriginalLine[] {
  const lines: OriginalLine[] = [];
  const run = (species: string | undefined, st: FaceFrameStock) => {
    const s = { ...st, ...change };
    const pieces = faceFramePieces(p, species);
    if (!pieces.length) return;
    const r = faceFrameNeeds(pieces, s);
    const perLF = s.pricePerLF ?? 0;
    const boughtLF = r.byLength.reduce((t, b) => t + (b.count * b.length) / 12, 0);
    const rough = r.boards.reduce((t, b) => t + b.length, 0) / 12;
    lines.push({
      species: s.species, board: s.board ?? `${s.boardWidth}" wide`, pieces: pieces.length, boardsInPlan: r.boards.length, byLength: r.byLength,
      boughtBoards: r.byLength.reduce((t, b) => t + b.count, 0), boughtLF, buyLF: r.buyLF, roughLF: rough,
      // The cost as the calculation priced it (buyLF × $/LF, or BF × $/BF)
      cost: r.cost, perLF: perLF || (r.buyLF ? r.cost / r.buyLF : 0),
      widerThanBoard: pieces.filter((x) => x.width + s.ripAllowance > s.boardWidth - s.edgeCleanup + 1e-6).length,
      thickerThanBoard: 0,
    });
  };
  run(undefined, ffStockOf(p));
  for (const sp of otherSpecies(p)) if (opts.framing !== false || !/^2x|framing/i.test(sp)) run(sp, stockFor(p, sp));
  return lines;
}

/** Step by step, what each habit of the old calculation added, ending at the new plan's optimized stock (C). */
export interface WaterfallStep { step: string; lf: number; boards: number; cost: number; delta: { lf: number; cost: number }; kind: 'avoidable' | 'legitimate' | 'result' }
export function waterfall(p: Project, plan: SolidStockPlan): WaterfallStep[] {
  const tot = (ls: OriginalLine[], f: (l: OriginalLine) => number) => ls.reduce((t, l) => t + f(l), 0);
  const steps: WaterfallStep[] = [];
  const push = (step: string, lf: number, boards: number, cost: number, kind: WaterfallStep['kind']) => {
    const prev = steps[steps.length - 1];
    steps.push({ step, lf, boards, cost, delta: prev ? { lf: lf - prev.lf, cost: cost - prev.cost } : { lf: 0, cost: 0 }, kind });
  };
  const perLF = (l: OriginalLine) => l.perLF;
  const asIssued = originalMethod(p);
  const w = ffStockOf(p).waste, wp = `${Math.round(w * 100)}%`;
  push(`As recommended (boards by length, each length rounded up after +${wp})`, tot(asIssued, (l) => l.boughtLF), tot(asIssued, (l) => l.boughtBoards), tot(asIssued, (l) => l.boughtLF * perLF(l)), 'result');
  push('Without rounding each length group up separately', tot(asIssued, (l) => l.buyLF), tot(asIssued, (l) => l.boardsInPlan * (1 + w)), tot(asIssued, (l) => l.buyLF * perLF(l)), 'avoidable');
  push(`Without the ${wp} added on top of the plan`, tot(asIssued, (l) => l.roughLF), tot(asIssued, (l) => l.boardsInPlan), tot(asIssued, (l) => l.roughLF * perLF(l)), 'avoidable');
  const noFraming = originalMethod(p, {}, { framing: false });
  push('Without 2x framing lumber listed as hardwood', tot(noFraming, (l) => l.roughLF), tot(noFraming, (l) => l.boardsInPlan), tot(noFraming, (l) => l.roughLF * perLF(l)), 'avoidable');
  const trim = originalMethod(p, { endTrim: plan.settings.endTrim }, { framing: false });
  push(`End trim ${fmtIn(plan.settings.endTrim)} a board end instead of 2"`, tot(trim, (l) => l.roughLF), tot(trim, (l) => l.boardsInPlan), tot(trim, (l) => l.roughLF * perLF(l)), 'avoidable');
  const rip = originalMethod(p, { endTrim: plan.settings.endTrim, ripAllowance: plan.settings.joint, edgeCleanup: plan.settings.edgeCleanup }, { framing: false });
  push(`Rip allowance ${fmtIn(plan.settings.joint)} + kerf, no edge cleanup on surfaced stock (3 strips of 1 1/2" from a 1x6, not 2)`, tot(rip, (l) => l.roughLF), tot(rip, (l) => l.boardsInPlan), tot(rip, (l) => l.roughLF * perLF(l)), 'avoidable');
  // The same parts the old list had (the face frame stock list), planned the new way
  const same = planFrom({ requirements: plan.requirements.filter((r) => r.origin === 'faceframe'), framing: [], notCovered: [] }, { ...plan.settings, defect: 0 }, (sp) => catalogFor(sp, p, plan.settings)).totals.optimized;
  push('New plan, same parts: widths share strips, strips share boards of any length, board widths chosen, wide and thick parts made physically', same.lf, same.boards, same.cost, 'result');
  const o = plan.totals.optimized;
  if (Math.abs(o.lf - same.lf) > 1e-6) push('Plus the parts the old list left out (solid tops and caps, furniture): the whole plan (C)', o.lf, o.boards, o.cost, 'legitimate');
  return steps;
}

/** One board's cutting diagram as SVG: trims hatched, blanks labeled, offcuts green, the rest waste. */
export function boardSvg(b: CutBoard, s: SolidStockPlan['settings']): string {
  const scale = Math.min(6, 900 / b.l);
  const W = b.l * scale, H = Math.max(b.w * scale * 1.6, 40);
  const k = H / b.w;
  // Strip 1 (the near edge) at the top, as the sequence lists them
  const X = (x: number) => +(x * scale).toFixed(1), Y = (y: number) => +(y * k).toFixed(1);
  const parts: string[] = [];
  parts.push(`<rect x="0" y="0" width="${W.toFixed(1)}" height="${H.toFixed(1)}" class="waste"/>`);
  if (b.kind !== 'inventory') parts.push(`<rect x="0" y="0" width="${X(s.endTrim)}" height="${H.toFixed(1)}" class="trim"/>`, `<rect x="${X(b.l - s.endTrim)}" y="0" width="${X(s.endTrim)}" height="${H.toFixed(1)}" class="trim"/>`);
  for (const o of b.offcuts) parts.push(`<rect x="${X(o.x)}" y="${Y(o.y)}" width="${X(o.l)}" height="${(o.w * k).toFixed(1)}" class="offcut"><title>Offcut ${fmtIn(o.l)} × ${fmtIn(o.w)}</title></rect>`);
  for (const st of b.strips) for (const it of st.items) {
    const x = X(it.x), y = Y(it.y), w = X(it.blank.l), h = +(it.blank.w * k).toFixed(1);
    const text = `${it.blank.label} ${fmtIn(it.blank.l)} × ${fmtIn(it.blank.w)}`;
    parts.push(`<g><rect x="${x}" y="${y}" width="${w}" height="${h}" class="part"><title>${esc(it.blank.req)}: ${esc(text)}</title></rect>`
      + (w > 40 && h > 9 ? `<text x="${x + 3}" y="${y + Math.min(h - 2, 11)}" class="lbl">${esc(text.length * 5 > w ? it.blank.label.slice(0, Math.max(3, Math.floor(w / 5.5))) : text)}</text>` : '') + '</g>');
  }
  // Grain arrow
  parts.push(`<path d="M ${W - 46} ${H - 6} h 36 m -5 -3 l 5 3 l -5 3" class="grain"/>`);
  return `<svg viewBox="-1 -1 ${(W + 2).toFixed(1)} ${(H + 2).toFixed(1)}" width="${(W + 2).toFixed(0)}" height="${(H + 2).toFixed(0)}" role="img" aria-label="Board ${b.n} cutting diagram">${parts.join('')}</svg>`;
}

/** The order to cut a board: trim, rip each strip, crosscut each strip. */
export function cutSequence(b: CutBoard, s: SolidStockPlan['settings']): string[] {
  const out: string[] = [];
  if (b.kind !== 'inventory') out.push(`Trim ${fmtIn(s.endTrim)} off each end (checks, snipe).`);
  const strips = [...b.strips.filter((x) => !x.fromOffcut).sort((x, y) => x.y - y.y), ...b.strips.filter((x) => x.fromOffcut)];
  strips.forEach((st, i) => {
    out.push(st.fromOffcut
      ? `From the offcut kept above: rip a strip at ${fmtIn(st.w)} (jointing included).`
      : `Rip strip ${i + 1} at ${fmtIn(st.w)} (this includes the jointing allowance; joint the sawn edge after ripping).`);
    out.push(`  Crosscut it: ${st.items.map((it) => `${it.blank.label} ${fmtIn(it.blank.l)}${it.blank.w < st.w - 1e-6 ? ` (rip to ${fmtIn(it.blank.w)})` : ''}`).join(', ')}.`);
  });
  for (const o of b.offcuts) out.push(`Keep offcut ${fmtIn(o.l)} × ${fmtIn(o.w)}.`);
  return out;
}

const css = `
:root{--ink:#1d1d1f;--mute:#5f6368;--line:#d0d4d9;--part:#dbe7f5;--partln:#3d6fa8;--off:#d8efd9;--offln:#3f8a46;--waste:#f1f1f1;--trim:#c9c9c9;--bg:#fff}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--ink:#e8e8ea;--mute:#a0a4aa;--line:#3a3f46;--part:#203247;--partln:#7fb0e6;--off:#1f3a22;--offln:#7cc485;--waste:#26282c;--trim:#3a3c40;--bg:#161719}}
:root[data-theme="dark"]{--ink:#e8e8ea;--mute:#a0a4aa;--line:#3a3f46;--part:#203247;--partln:#7fb0e6;--off:#1f3a22;--offln:#7cc485;--waste:#26282c;--trim:#3a3c40;--bg:#161719}
body{font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:var(--ink);background:var(--bg);margin:0;padding:16px;max-width:1100px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:24px 0 6px;border-bottom:1px solid var(--line);padding-bottom:3px}h3{font-size:14px;margin:16px 0 4px}
.mute{color:var(--mute)}table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border-bottom:1px solid var(--line);padding:3px 6px;text-align:left;vertical-align:top}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}.warn{border-left:3px solid #c77700;padding:4px 8px;margin:4px 0}
.wrap{overflow-x:auto}svg .part{fill:var(--part);stroke:var(--partln);stroke-width:.8}svg .offcut{fill:var(--off);stroke:var(--offln);stroke-width:.6;stroke-dasharray:3 2}
svg .waste{fill:var(--waste);stroke:var(--ink);stroke-width:.8}svg .trim{fill:var(--trim)}svg .lbl{font-size:9px;fill:var(--ink)}svg .grain{stroke:var(--mute);fill:none;stroke-width:1}
.board{break-inside:avoid;margin:10px 0 16px}.legend span{display:inline-block;width:12px;height:10px;margin:0 4px 0 12px;vertical-align:middle;border:1px solid var(--line)}
ol.seq{margin:4px 0 0 18px;padding:0}@media print{body{padding:0;max-width:none}h2{break-after:avoid}.pb{break-before:page}}
`;

export interface ReportOptions { title: string; subtitle?: string; status?: string; comparison?: WaterfallStep[]; original?: OriginalLine[] }

/** The printable plan: purchasing summary first (for the yard), then A–E, then the boards (for the shop). */
export function solidStockHtml(plan: SolidStockPlan, o: ReportOptions): string {
  const s = plan.settings;
  const h: string[] = [];
  h.push(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title><style>${css}</style></head><body>`);
  h.push(`<h1>${esc(o.title)}</h1>${o.subtitle ? `<div class="mute">${esc(o.subtitle)}</div>` : ''}${o.status ? `<p class="warn"><b>${esc(o.status)}</b></p>` : ''}`);
  for (const w of plan.warnings) h.push(`<p class="warn">${esc(w)}</p>`);
  // D first: what to buy
  h.push('<h2>Purchase (D): take this to the yard</h2>');
  h.push('<table><tr><th>Species</th><th>Board (S4S, actual)</th><th class="n">Length</th><th class="n">Boards</th><th class="n">Lineal ft</th><th class="n">Board ft</th><th class="n">Cost</th></tr>');
  for (const l of plan.purchase) h.push(`<tr><td>${esc(l.species)}</td><td>${esc(l.size)}</td><td class="n">${ft(l.l)}</td><td class="n">${l.count}</td><td class="n">${l.lf.toFixed(0)}</td><td class="n">${l.bf.toFixed(1)}</td><td class="n">${money(l.cost)}</td></tr>`);
  const P = plan.totals.purchase, C = plan.totals.optimized;
  h.push(`<tr><th>Total</th><th></th><th></th><th class="n">${P.boards}</th><th class="n">${P.lf.toFixed(0)}</th><th class="n">${P.bf.toFixed(1)}</th><th class="n">${money(P.cost)}</th></tr></table>`);
  h.push(`<p class="mute">Includes ${plan.spares.reduce((t, x) => t + x.count, 0)} spare board(s) for defects, color and grain selection: ${Math.round(s.defect * 100)}% of the lineal feet in each species and thickness, rounded to the nearest whole board once (${plan.spares.map((x) => `${x.count} × ${esc(x.species.toLowerCase())} ${esc(x.size)} ${ft(x.l)}`).join('; ') || 'none'}). Board feet are tallied on the nominal size (a 3/4 x 5-1/2 is a 1x6). Cost at the price list in the program.</p>`);
  const inv = plan.optimized.filter((l) => l.kind === 'inventory');
  if (inv.length) h.push(`<p>From shop inventory (not bought): ${inv.map((l) => `${l.count} × ${esc(l.size)} ${ft(l.l)}`).join('; ')}.</p>`);
  // Summary A–E
  h.push('<h2>The five quantities</h2><table><tr><th></th><th>What it is</th><th class="n">Boards</th><th class="n">Lineal ft</th><th class="n">Board ft</th><th class="n">Cost</th></tr>');
  h.push(`<tr><td>A</td><td>Finished components (${plan.totals.finished.parts} parts), net</td><td></td><td></td><td class="n">${plan.totals.finished.bf.toFixed(1)}</td><td></td></tr>`);
  h.push(`<tr><td>B</td><td>Rough requirements: each part with its allowances</td><td></td><td></td><td class="n">${plan.totals.rough.bf.toFixed(1)}</td><td></td></tr>`);
  h.push(`<tr><td>C</td><td>Optimized stock: the boards in the cutting plan (yield ${(plan.totals.yield * 100).toFixed(0)}% of board area)</td><td class="n">${C.boards}</td><td class="n">${C.lf.toFixed(0)}</td><td class="n">${C.bf.toFixed(1)}</td><td class="n">${money(C.cost)}</td></tr>`);
  h.push(`<tr><td>D</td><td>Recommended purchase: C + spares for defects</td><td class="n">${P.boards}</td><td class="n">${P.lf.toFixed(0)}</td><td class="n">${P.bf.toFixed(1)}</td><td class="n">${money(P.cost)}</td></tr>`);
  h.push(`<tr><td>E</td><td>Estimating allowance: ${esc(plan.estimate.note)}</td><td></td><td class="n">${plan.estimate.lf.toFixed(0)}</td><td class="n">${plan.estimate.bf.toFixed(1)}</td><td class="n">${money(plan.estimate.cost)}</td></tr></table>`);
  h.push(`<p class="mute">Allowances (all settable): crosscut ${fmtIn(s.lengthAllowance)} a part (furniture ${fmtIn(s.furnitureLengthAllowance)}; tenons are already in the finished length), joint ${fmtIn(s.joint)} a sawn edge, kerf ${fmtIn(s.kerf)}, end trim ${fmtIn(s.endTrim)} a board end, glued panels +${fmtIn(s.panelWidth)} wide and +${fmtIn(s.panelLength)} long, ${fmtIn(s.glueJoint)} jointed off each glue edge, ${fmtIn(s.flatten)} flattened off a glued panel or laminated blank, glue-up boards no wider than ${fmtIn(s.maxGlueBoard)}. Board lengths evaluated: ${s.lengths.map((l) => ft(l)).join(', ')}${s.longLengths.length ? ` (and ${s.longLengths.map((l) => ft(l)).join(', ')} for long parts)` : ''}. Offcuts kept from ${fmtIn(s.minOffcut.l)} × ${fmtIn(s.minOffcut.w)}.</p>`);
  if (o.comparison) {
    h.push('<h2>Compared with the calculation used until now</h2><table><tr><th>Step</th><th class="n">Lineal ft</th><th class="n">Boards</th><th class="n">Cost</th><th class="n">Change</th></tr>');
    for (const w of o.comparison) h.push(`<tr><td>${esc(w.step)}${w.kind === 'avoidable' ? ' <span class="mute">(avoidable)</span>' : ''}</td><td class="n">${w.lf.toFixed(0)}</td><td class="n">${w.boards.toFixed(w.boards % 1 ? 1 : 0)}</td><td class="n">${money(w.cost)}</td><td class="n">${w.delta.lf ? `${w.delta.lf > 0 ? '+' : ''}${w.delta.lf.toFixed(0)} LF` : ''}</td></tr>`);
    h.push('</table><p class="mute">Each step changes one thing from the step above it, so the changes add up. The old calculation priced and listed only the face frame stock list; the new plan also covers furniture and solid tops, so its total can include parts the old list never had (see the original lines below).</p>');
  }
  if (o.original) {
    h.push('<table><tr><th>Old list</th><th>Board</th><th class="n">Pieces</th><th>Boards recommended</th><th class="n">Lineal ft</th><th class="n">Wider than the board</th></tr>');
    for (const l of o.original) h.push(`<tr><td>${esc(l.species)}</td><td>${esc(l.board)}</td><td class="n">${l.pieces}</td><td>${l.byLength.map((b) => `${b.count} × ${ft(b.length)}`).join(', ')}</td><td class="n">${l.boughtLF.toFixed(0)}</td><td class="n">${l.widerThanBoard}</td></tr>`);
    h.push('</table>');
  }
  // A and B
  h.push('<h2 class="pb">Components (A) and rough requirements (B)</h2><div class="wrap"><table><tr><th>Id</th><th>Species</th><th>Finished L × W × T</th><th>Rough L × W × T</th><th>Made</th><th>Allowances</th></tr>');
  for (const r of plan.requirements) {
    const made = r.how === 'rip' ? `from ${fmtIn(r.stockT)}` : r.how === 'glue-up' ? `${stripsText(r.glueUp!)}, ${fmtIn(r.stockT)}` : r.how === 'laminate' ? `${r.lamination!.layers} layers of ${fmtIn(r.lamination!.layerT)}` : `${r.lamination!.layers} layers, ${r.glueUp!.strips} strips each`;
    h.push(`<tr><td>${esc(r.id)}</td><td>${esc(r.species)}${r.grade === 'paint' ? ' (paint)' : ''}</td><td>${fmtIn(r.finished.l)} × ${fmtIn(r.finished.w)} × ${fmtIn(r.finished.t)}</td><td>${fmtIn(r.rough.l)} × ${fmtIn(r.rough.w)} × ${fmtIn(r.rough.t)}</td><td>${esc(made)}${r.joinery ? `<div class="mute">joints ${esc(r.joinery)}</div>` : ''}</td><td class="mute">${r.allowances.map((a) => `${esc(a.label)} ${fmtIn(a.inches)}`).join('; ')}</td></tr>`);
  }
  h.push('</table></div>');
  if (plan.framing.length) {
    h.push(`<h3>Construction lumber (not hardwood, bought separately)</h3><p>${plan.framing.length} pieces: ${[...new Set(plan.framing.map((f) => f.name))].map(esc).join(', ')}.</p>`);
  }
  // Boards
  h.push('<h2 class="pb">Cutting plan, board by board</h2><p class="legend mute">Grain runs along the board.<span style="background:var(--part)"></span>part<span style="background:var(--off)"></span>offcut to keep<span style="background:var(--trim)"></span>end trim<span style="background:var(--waste)"></span>waste</p>');
  for (const g of plan.groups) {
    h.push(`<h3>${esc(g.species)}, ${fmtIn(g.t)} (${g.boards.length} board${g.boards.length === 1 ? '' : 's'})</h3>`);
    for (const b of g.boards) {
      const used = b.usedArea / (b.w * b.l);
      h.push(`<div class="board"><b>Board ${b.n}</b>: ${esc(b.species)} ${esc(b.size)}, ${ft(b.l)}${b.kind === 'inventory' ? ' (shop inventory)' : ''} <span class="mute">${(used * 100).toFixed(0)}% used</span><div class="mute">${esc(clearNeeds(b, s))}</div><div class="wrap">${boardSvg(b, s)}</div><ol class="seq">${cutSequence(b, s).map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>`);
    }
    for (const u of g.unmakeable) h.push(`<p class="warn">Not on any board: ${esc(u.label)} (${esc(u.req)}): ${esc(u.why)}.</p>`);
  }
  h.push('</body></html>');
  return h.join('\n');
}

/** A&B as CSV rows, for the shop's own spreadsheet. */
export function requirementsCsv(plan: SolidStockPlan): string {
  const rows = [['id', 'assembly', 'name', 'species', 'grade', 'finished_l', 'finished_w', 'finished_t', 'rough_l', 'rough_w', 'rough_t', 'made', 'blanks', 'appearance', 'grain_match', 'offcuts_ok']];
  for (const r of plan.requirements) rows.push([r.id, r.assembly, r.name, r.species, r.grade, ...[r.finished.l, r.finished.w, r.finished.t, r.rough.l, r.rough.w, r.rough.t].map((v) => v.toFixed(4)), r.how, String(blanksOf(r).length), r.appearance, String(r.grainMatch), String(r.offcutsOk)]);
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n') + '\n';
}
