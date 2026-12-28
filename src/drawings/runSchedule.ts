// The run overview for the shop (owner, 2026-12-28): every cabinet on a wall with its ID, family,
// sizes and what makes it differ from its family's typical cabinet. Differences are bold,
// underlined and marked ◆ so they survive a grayscale print, and a 1/16" narrower cabinet is
// found at a glance. Every size here is the cabinet's own or the builder's (families.ts).
import type { Project, WallId } from '../model/types';
import { cabinetFamilies, exceptionsOf, type Family } from '../model/families';
import { cabinetsOn } from './views';
import { fmt } from '../units';
import { shopIds } from '../model/shopIds';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function runScheduleHtml(p: Project, wall: WallId, fams: Family[] = cabinetFamilies(p)): string {
  const cs = cabinetsOn(p, wall).slice().sort((a, b) => (a.kind === b.kind ? a.offset - b.offset : a.kind === 'base' ? -1 : b.kind === 'base' ? 1 : a.kind.localeCompare(b.kind)));
  if (!cs.length) return '';
  const where = new Map<string, { f: Family; v: Family['variants'][number] }>();
  for (const f of fams) for (const v of f.variants) for (const id of v.ids) where.set(id, { f, v });
  const ids = shopIds(p);
  const onWall = new Set(cs.map((c) => c.id));
  const famsHere = fams.filter((f) => f.variants.some((v) => v.ids.some((id) => onWall.has(id))));
  const rows = cs.map((c) => {
    const w = where.get(c.id);
    const ex = w ? exceptionsOf(w.v, w.f.typical) : [];
    const size = (what: 'width' | 'height' | 'depth', v: number) => {
      const off = ex.some((e) => e.what === what);
      return `<td class="n${off ? ' x' : ''}">${fmt(v)}${off ? ' ◆' : ''}</td>`;
    };
    const same = w ? w.v.ids.filter((id) => id !== c.id).map((id) => ids.get(id)?.tag ?? id) : [];
    const stiles = w?.v.facts.stiles.map((v) => fmt(v)).join(' / ') ?? '';
    const text = ex.filter((e) => e.what !== 'part' && e.what !== 'stiles').map((e) => (e.what === 'width' || e.what === 'height' || e.what === 'depth' || e.what === 'handing' ? `<span class="x">${esc(e.text)}</span>` : esc(e.text)));
    const parts = ex.find((e) => e.what === 'part');
    return `<tr><td><span class="tag">${esc(ids.get(c.id)!.tag)}</span></td><td class="small">${esc(ids.get(c.id)!.code)}</td><td>${w ? esc(w.f.key) : ''}</td><td>${same.length ? esc(same.join(', ')) : 'unique'}</td>`
      + `<td class="n">${fmt(c.offset)}</td>${size('width', c.width)}${size('height', c.height)}${size('depth', c.depth)}<td class="n">${fmt(c.elevation)}</td>`
      + `<td class="n${ex.some((e) => e.what === 'stiles') ? ' x' : ''}">${stiles}</td><td>${text.join(' · ') || '—'}${parts ? `<div class="small">${esc(parts.text)}</div>` : ''}</td></tr>`;
  });
  const famRows = famsHere.map((f) => `<tr><td><b>${esc(f.key)}</b></td><td>${f.variants.map((v) => `${v === f.typical ? 'typical' : v.ids.length > 1 ? 'A' : 'B'}: ${esc(v.names.join(', '))}${v.ids.length > 1 ? ` (make ${v.ids.length})` : ''}`).join('<br>')}</td></tr>`);
  return `<h2>Cabinet schedule</h2>
    <p class="small">Left to right, from the left corner; bottoms above the finished floor. <b>◆ bold underlined</b>: differs from the typical cabinet of its family. Same as: completely identical cabinets (parts, machining, hinge side), built from one drawing. Shop code: fixed for each cabinet whatever its name; parts are labelled with the cabinet and their parts-list number.</p>
    <table class="runsched"><tr><th>ID</th><th>Shop code</th><th>Family</th><th>Same as</th><th>From left</th><th>Width</th><th>Height</th><th>Depth</th><th>Bottom</th><th>Stiles L / R</th><th>Differs from typical</th></tr>${rows.join('')}</table>
    <h3>Families</h3>
    <p class="small">A family shares construction: same parts, materials, joinery and hardware. Inside it, identical cabinets share a variant; other variants differ only in size or are mirror images, listed above.</p>
    <table class="runsched"><tr><th>Family</th><th>Variants</th></tr>${famRows.join('')}</table>`;
}
