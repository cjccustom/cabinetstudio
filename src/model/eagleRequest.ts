// Quote requests laid out the way Eagle's website asks for them: one request each for doors
// (with end panels), drawer fronts and drawer boxes, with Eagle's own names and option codes.
import { roomProjects } from './rooms';
import type { Project } from './types';
import { buildParts, eff } from './parts';
import { resolveEnds } from './layout';
import { eagleWood, edgeText, hingeTypes, minBoringStile, panelByCode, panelText, slides, styleById } from './eagle';
import { doorHinges } from './mounting';
import { hardwareOrder } from './hardware';
import { bbox } from './pulls';
import { fmt } from '../units';

/** Eagle's order grid: finished sizes in sixteenths. */
export const EAGLE_GRID = 1 / 16;
/** Eagle's per-piece size tolerance, as the owner has it (2026-12-28). */
export const EAGLE_TOLERANCE = 1 / 32;
const onGrid = (v: number) => Math.abs(v / EAGLE_GRID - Math.round(v / EAGLE_GRID)) < 1e-6;

export type RequestKind = 'doors' | 'fronts' | 'boxes';
export const requestTitle: Record<RequestKind, string> = { doors: 'Doors & panels', fronts: 'Drawer fronts', boxes: 'Drawer boxes' };

export interface EagleRequest {
  kind: RequestKind;
  /** Settings picked once per request, in the order the form asks for them. */
  config: [string, string][];
  columns: string[];
  lines: (string | number)[][];
  /** Settings that need checking against Eagle's form before submitting. */
  check: string[];
  /** Per line (same order as lines): hinge sides, cup positions and anything that makes it quote only. */
  extra: { left: number; right: number; cups: string; quoteOnly: string[] }[];
  /** To confirm with Eagle before any order, whatever the sizes: the boring against the hinge part, the hinge sides. */
  confirm: string[];
  /** Why this request can only be sent for pricing: no order until each is settled in writing. */
  quoteOnly: string[];
}

/** Eagle's form takes decimal inches. */
const dec = (v: number) => +v.toFixed(3);
/** Fractions the way Eagle writes them: 2-1/4", 3/4". */
export function eagleFraction(v: number): string {
  const whole = Math.floor(v + 1e-6);
  const n = Math.round((v - whole) * 16);
  if (!n) return `${whole}"`;
  let num = n, den = 16;
  while (num % 2 === 0) { num /= 2; den /= 2; }
  return whole ? `${whole}-${num}/${den}"` : `${num}/${den}"`;
}

interface Piece { kind: RequestKind; type: string; w: number; h: number; d?: number; rail?: number; stile?: number; center?: string; config: [string, string][]; check: string[]; hinge?: 'left' | 'right'; cups?: number[]; pairGap?: number; cab?: string }

function frontConfig(p: Project, cabId: string, kind: 'doors' | 'fronts', slab: boolean): { config: [string, string][]; check: string[] } {
  const c = p.cabinets.find((x) => x.id === cabId)!;
  const s = eff(c, p.settings);
  const style = styleById(s.doorStyleId);
  const check: string[] = [];
  const wood = style.line === 'MDF' ? 'MDF' : eagleWood[s.doorMaterial] ?? s.doorMaterial;
  const boring = kind === 'doors' ? hingeTypes[s.hingeType].boring : 'None';
  if (slab) {
    return { config: [['Construction Type', 'Slab'], ['Wood Type', wood], ['Door Thickness', eagleFraction(s.doorThickness)], ['Finish', 'None'], ['Hinge Holes', boring]], check: ['Slab doors haven’t been ordered through the app yet'] };
  }
  if (style.line === 'MDF') check.push(`${style.name} is an MDF door; only paint-grade maple 5-piece has been ordered through the app`);
  const stile = style.fixedStile ? style.stile : s.doorStile;
  if (kind === 'doors' && stile < minBoringStile && style.id !== 'barharbor') check.push(`Eagle won’t bore hinge cups in stiles under ${eagleFraction(minBoringStile)}`);
  const panel = panelByCode(kind === 'doors' ? s.centerPanel : s.frontPanel);
  const config: [string, string][] = [
    ['Construction Type', style.line === 'MDF' ? '2-Piece MDF' : '5-Piece Doors (Wood only)'],
    ['Wood Type', wood],
    ['Door Thickness', eagleFraction(s.doorThickness)],
    ['Rail and Stile Width', eagleFraction(stile)],
    ['Framing Bead', style.bead ? `${style.bead} (${style.name})` : style.name],
    ['Outside Edge', edgeText(s.outsideEdge)],
    ['Center Panel', panelText(panel)],
    ['Finish', 'None'],
    ['Hinge Holes', boring],
  ];
  return { config, check };
}

function pieces(job: Project): Piece[] {
  const out: Piece[] = [];
  // Every room's doors, fronts and boxes: the same size from two rooms is one line
  for (const p of roomProjects(job)) for (const c of p.cabinets) {
    const s = eff(c, p.settings);
    const parts = buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c));
    // Hinged doors in builder order, with their hinge edge and cups; doors side by side in a row with a gap are a pair
    const hinged = parts.filter((x) => x.role === 'door' && x.boxes.length && x.name !== 'Lift-up door');
    const hinges = doorHinges(p, c, parts);
    const boxes = hinged.map(bbox);
    const pairGap = (i: number) => {
      const b = boxes[i];
      const gaps = boxes.filter((o, j) => j !== i && Math.abs(o.y0 - b.y0) < 1e-6 && Math.abs(o.y1 - b.y1) < 1e-6)
        .map((o) => (o.x0 >= b.x1 ? o.x0 - b.x1 : b.x0 - o.x1)).filter((g) => g >= -1e-6 && g < 1);
      return gaps.length ? Math.min(...gaps) : undefined;
    };
    for (const part of parts) {
      const o = part.order;
      if (!o) continue;
      if (o.item === 'drawerBox') {
        const slide = slides.find((x) => x.id === s.drawerSlide);
        const notch = slide?.id === 'tandem' ? '1-3/8' : slide?.id === 'sidemount' ? 'None' : 'Check';
        out.push({
          kind: 'boxes', type: 'Drawer', w: o.w, h: o.h, d: o.d,
          config: [['Delivery Type', 'Eagle Delivery'], ['Ship to', 'Billing Address'], ['Drawer material', `${eagleFraction(s.drawerSide).replace('"', '')} maple`], ['Hardware', 'no-hardware'], ['Locking Device', 'none'], ['Rear Mounting Bracket', 'none']],
          check: notch === 'Check' ? ['Notch and bore for these slides'] : [],
        });
        continue;
      }
      const kind = o.item === 'drawerFront' ? 'fronts' : 'doors';
      const fc = frontConfig(p, c.id, kind, o.rail == null);
      // Lift-up doors hang on Aventos brackets: no hinge cups, so they go on their own request
      const lift = o.spec.includes('lift-up');
      const config: [string, string][] = lift ? fc.config.map(([k, v]): [string, string] => [k, k === 'Hinge Holes' ? 'None' : v]) : fc.config;
      const check = lift ? [...fc.check, 'Lift-up doors (Blum Aventos): no hinge holes'] : fc.check;
      const center = o.centerRail && o.centerStile ? 'Center rail & stile' : o.centerRail ? 'Center rail' : o.centerStile ? 'Center stile' : undefined;
      const big = Math.max(o.w, o.h);
      const warn = big > 95 ? [`A ${dec(o.w)} x ${dec(o.h)} piece is over Eagle's 95" maximum`]
        : big > 84 ? [`A ${dec(o.w)} x ${dec(o.h)} piece is over 84": Eagle doesn't warrant it`]
        : o.rail == null && big > 44 && /mdf/i.test(config.find((x) => x[0] === 'Wood Type')?.[1] ?? '') ? [`A ${dec(o.w)} x ${dec(o.h)} one-piece MDF piece is over 44": Eagle doesn't warrant it`]
        : o.rail != null && big > 50 && !center ? [`A ${dec(o.w)} x ${dec(o.h)} piece is over 50" without a center rail: Eagle doesn't warrant it`] : [];
      const hi = hinged.indexOf(part);
      const hg = hi >= 0 && !lift ? hinges[hi] : undefined;
      out.push({ kind, type: o.item === 'door' ? 'Door' : o.item === 'endPanel' ? 'Panel' : 'Drawer Front', w: o.w, h: o.h, rail: o.rail, stile: o.stile, center, config,
        hinge: hg?.edge, cups: hg?.ys.map((y) => y - hg.y0), pairGap: hi >= 0 ? pairGap(hi) : undefined, cab: c.name, check: [...check, ...warn, ...(center ? ['Eagle only adds a center rail or stile when it\'s asked for: note it on each line marked below'] : [])] });
    }
  }
  return out;
}

/** One request per kind and per set of options; a job with two door styles gets two door requests. */
export function eagleRequests(p: Project): EagleRequest[] {
  const groups = new Map<string, Piece[]>();
  for (const pc of pieces(p)) {
    const key = pc.kind + JSON.stringify(pc.config);
    groups.set(key, [...(groups.get(key) ?? []), pc]);
  }
  const order: RequestKind[] = ['doors', 'fronts', 'boxes'];
  // The hinges these cups are bored for, from the hardware order, so the boring is confirmed against the part
  const hingeParts = [...new Set(hardwareOrder(p).lines.filter((l) => l.group === 'hinges' && l.part.category === 'hinge').map((l) => l.part.part))];
  return [...groups.values()]
    .sort((a, b) => order.indexOf(a[0].kind) - order.indexOf(b[0].kind))
    .map((list) => {
      const kind = list[0].kind;
      const counts = new Map<string, { pc: Piece; qty: number }>();
      for (const pc of list) {
        const key = [pc.type, dec(pc.w), dec(pc.h), pc.d ?? '', pc.rail ?? '', pc.stile ?? '', pc.center ?? ''].join('|');
        const row = counts.get(key);
        if (row) row.qty++; else counts.set(key, { pc, qty: 1 });
      }
      const rows = [...counts.values()];
      const check = [...new Set(list.flatMap((pc) => pc.check))];
      if (kind === 'boxes') {
        const notch = list[0].check.length ? 'Check' : '1-3/8';
        rows.sort((a, b) => b.pc.h - a.pc.h || b.pc.w - a.pc.w);
        return {
          kind, config: list[0].config, check, extra: [], quoteOnly: [], confirm: [],
          columns: ['Line#', 'Qty', 'Height', 'Width', 'Depth', 'Bottom', 'Notch Bore', 'Finish', 'Finish Front', 'Scoop', 'Engrave'],
          lines: rows.map((r, i) => [i + 1, r.qty, dec(r.pc.h), dec(r.pc.w), dec(r.pc.d ?? 0), '1/4"', notch, 'Yes', 'No', 'No', 'No']),
        };
      }
      rows.sort((a, b) => (a.pc.type === b.pc.type ? 0 : a.pc.type === 'Door' ? -1 : 1) || b.pc.h - a.pc.h || b.pc.w - a.pc.w);
      const slab = list[0].rail == null;
      const notes = rows.some((r) => r.pc.center);
      const sizeKey = (pc: Piece) => [pc.type, dec(pc.w), dec(pc.h), pc.d ?? '', pc.rail ?? '', pc.stile ?? '', pc.center ?? ''].join('|');
      const extra = rows.map((r) => {
        const same = list.filter((pc) => sizeKey(pc) === sizeKey(r.pc));
        const left = same.filter((pc) => pc.hinge === 'left').length, right = same.filter((pc) => pc.hinge === 'right').length;
        const cups = [...new Set(same.filter((pc) => pc.cups?.length).map((pc) => pc.cups!.map((y) => fmt(y)).join(', ')))].join('; ');
        const quoteOnly: string[] = [];
        for (const [what, v] of [['width', r.pc.w], ['height', r.pc.h]] as const) {
          if (onGrid(v)) continue;
          const up = Math.ceil(v / EAGLE_GRID - 1e-6) * EAGLE_GRID, down = Math.floor(v / EAGLE_GRID + 1e-6) * EAGLE_GRID;
          let t = `${fmt(v)} ${what} is finer than Eagle's 1/16" order grid: quote only. Ask Eagle to quote this exact size and state its tolerance (±${fmt(EAGLE_TOLERANCE)} assumed); don't let it be rounded.`;
          const gap = what === 'width' ? same.map((pc) => pc.pairGap).find((g) => g != null) : undefined;
          if (gap != null) {
            const gUp = gap - 2 * (up - v), gDown = gap + 2 * (v - down), gAlt = gap - (up - v) + (v - down);
            t += ` These are pairs with a ${fmt(gap)} gap: both at ${fmt(up)} leaves ${gUp > 1e-6 ? fmt(gUp) : 'no gap'}${gUp - 2 * EAGLE_TOLERANCE > 1e-6 ? '' : ' and the doors can touch at tolerance'}; both at ${fmt(down)} leaves ${fmt(gDown)}; one of each leaves ${fmt(gAlt)} with the doors ${fmt(up - down)} different.`;
          }
          quoteOnly.push(t);
        }
        return { left, right, cups, quoteOnly };
      });
      const hinged = extra.some((x) => x.left + x.right > 0);
      const boring = list[0].config.find(([k]) => k === 'Hinge Holes')?.[1];
      const confirm = hinged && boring && boring !== 'None' ? [`Confirm with Eagle that ${boring} suits the hinges${hingeParts.length ? ` (${hingeParts.join(', ')})` : ''} and the cup positions listed, and the hinge side of each door`] : [];
      const quoteOnly = extra.flatMap((x, i) => x.quoteOnly.map((t) => `Line ${i + 1}: ${t}`));
      return {
        kind, config: list[0].config, check, extra, confirm,
        quoteOnly: [...quoteOnly, ...(quoteOnly.length ? ['No order until the exact sizes are agreed in writing with Eagle and the owner, with the hinge boring and the hinge side of each door.'] : [])],
        columns: [...(slab ? ['Line', 'Type', 'Qty', 'Width', 'Height'] : ['Line', 'Type', 'Qty', 'Width', 'Height', 'Rails', 'Stiles']), ...(notes ? ['Notes'] : []), ...(hinged ? ['Hinge side', 'Cups from bottom'] : [])],
        lines: rows.map((r, i) => {
          const base: (string | number)[] = [i + 1, r.pc.type, r.qty, dec(r.pc.w), dec(r.pc.h)];
          const x = extra[i];
          const side = [x.left ? `${x.left} left` : '', x.right ? `${x.right} right` : ''].filter(Boolean).join(', ');
          return [...(slab ? base : [...base, eagleFraction(r.pc.rail!), eagleFraction(r.pc.stile!)]), ...(notes ? [r.pc.center ?? ''] : []), ...(hinged ? [side || 'None', x.cups] : [])];
        }),
      };
    });
}

/** Plain text of one request, to paste or keep with the job. */
export function requestText(jobName: string, r: EagleRequest): string {
  const lines = [`${jobName}: Eagle quote request, ${requestTitle[r.kind].toLowerCase()}`, ''];
  for (const [k, v] of r.config) lines.push(`${k}: ${v}`);
  lines.push('', r.columns.join('\t'));
  for (const l of r.lines) lines.push(l.join('\t'));
  if (r.check.length) lines.push('', ...r.check.map((c) => `CHECK: ${c}`));
  if (r.confirm.length) lines.push('', ...r.confirm.map((c) => `CONFIRM: ${c}`));
  if (r.quoteOnly.length) lines.splice(1, 0, 'QUOTE REQUEST - NOT AN ORDER', ...r.quoteOnly.map((t) => `QUOTE ONLY: ${t}`));
  return lines.join('\n');
}
