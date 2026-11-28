// What the customer sees before they sign: the work in plain words, grouped by area, the materials
// and finishes, the price in sections, and options they can add. No dimensioned drawings and no
// cabinet-by-cabinet sizes until the job is sold, so the design can't be shopped to another builder.
import { topAttachLabel } from './joinery';
import { bedScope, bedsOf } from './bed';
import { caseScope, casesOf } from './casePiece';
import { jobRooms } from './rooms';
import { hardwareScope } from './pulls';
import type { Cabinet, Project, WallId } from './types';
import { cofferScope, electricianScopeOf, extraScope, isInterior, priceQuote, quoteOf, scopeLine, splitFor } from './quote';
import { autoSchedule, isAuto } from './schedule';
import { ladderScope } from './ladder';
import { furnitureOf, tableFinishLabel, tableScope } from './furniture';
import { wallNames } from './layout';
import { styleById } from './eagle';
import { customerProfile, profileByNum } from './moldings';
import { fridgeBelow } from './cabinetBase';
import { colorText } from './paintColors';
import { accentFinishes } from './cabinetFinish';
import { finishingItems, finishWord, paintGradeNote, stainCoatOf } from './finishing';

export interface ProposalOption { id: string; label: string; price: number; items: string[]; /** With the automatic schedule: the deposit's share of this item's price (built-ins 30%, furniture 50%). */ share?: number }
export interface ProposalArea { title: string; items: string[] }
export interface ProposalSummary {
  areas: ProposalArea[];
  materials: { label: string; value: string }[];
  options: ProposalOption[];
}

const optionId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'option';

/** The option names used in a job: cabinets and extras marked as offered on top of the base price. */
export function optionNames(p: Project): string[] {
  const rs = jobRooms(p).map((r) => r.project);
  const names = [...rs.flatMap((r) => r.cabinets.map((c) => c.option)), ...rs.flatMap((r) => lightingOptions(r).map((o) => o.name)), ...(p.quote?.extras ?? []).map((e) => e.option),
    ...(p.furniture ?? []).map((t) => t.option), ...(p.beds ?? []).map((b) => b.option), ...(p.cases ?? []).map((c) => c.option), ...(p.ladder?.on ? [p.ladder.option] : [])].map((n) => n?.trim()).filter((n): n is string => !!n);
  return [...new Set(names)];
}

/** Lighting kinds offered as options, with the cabinets that have them. */
function lightingOptions(p: Project): { kind: string; name: string; cabs: Cabinet[] }[] {
  const opts = p.cabLighting?.options ?? {};
  return Object.entries(opts)
    .filter(([, name]) => !!name?.trim())
    .map(([kind, name]) => ({ kind, name: name!.trim(), cabs: p.cabinets.filter((c) => c.lighting?.includes(kind as never)) }))
    .filter((o) => o.cabs.length);
}

const lightWords: Record<string, string> = {
  puck: 'Recessed puck lights', stile: 'Vertical LED strips lighting the shelves', shelfFront: 'LED strip in the top of each open section', under: 'Under-cabinet LED strips',
  shelves: 'Adjustable shelf lighting: an LED light under every shelf, so the shelves can still be moved', topAccent: 'LED accent uplight on top of the cabinets, washing up the wall',
};

/** The job with only some options in it (none = the base proposal). */
export function withOptions(p: Project, keep: string[] = []): Project {
  const on = (n?: string) => !n?.trim() || keep.includes(n.trim());
  // Lighting kinds offered as options come off the cabinets unless that option is kept
  const off = Object.entries(p.cabLighting?.options ?? {}).filter(([, n]) => n?.trim() && !on(n)).map(([k]) => k);
  const unlit = (c: Cabinet): Cabinet => (off.length && c.lighting?.some((k) => off.includes(k)) ? { ...c, lighting: c.lighting.filter((k) => !off.includes(k)) } : c);
  return {
    ...p,
    cabinets: p.cabinets.filter((c) => on(c.option)).map(unlit),
    // The other rooms of the job, each with its own lighting options
    ...(p.rooms?.length ? { rooms: p.rooms.map((r) => ({ ...r, cabinets: withOptions({ ...p, rooms: undefined, cabinets: r.cabinets ?? [], cabLighting: r.cabLighting } as Project, keep).cabinets })) } : {}),
    ...(p.quote ? { quote: { ...p.quote, extras: (p.quote.extras ?? []).filter((e) => on(e.option)) } } : {}),
    // Furniture offered as options: in only when kept
    ...(p.furniture ? { furniture: p.furniture.filter((t) => on(t.option)) } : {}),
    ...(p.beds ? { beds: p.beds.filter((b) => on(b.option)) } : {}),
    ...(p.cases ? { cases: p.cases.filter((c) => on(c.option)) } : {}),
    // The ladder offered as an option: off unless kept
    ...(p.ladder?.on && !on(p.ladder.option) ? { ladder: { ...p.ladder, on: false } } : {}),
  };
}

/** Each option's price: what adding it to the base proposal adds to the total, to the nearest $10. */
export function optionPrices(p: Project): ProposalOption[] {
  const names = optionNames(p);
  if (!names.length) return [];
  const base = priceQuote(withOptions(p)).total;
  return names.map((name) => {
    const price = Math.round((priceQuote(withOptions(p, [name])).total - base) / 10) * 10;
    const extras = (p.quote?.extras ?? []).filter((e) => e.option?.trim() === name).map((e) => (isInterior(e) ? extraScope(e) : e.label));
    const rs = jobRooms(withOptions(p, [name])).map((r) => r.project);
    const cabItems = rs.flatMap((r) => plainItems(r, r.cabinets.filter((c) => c.option?.trim() === name)));
    const lights = jobRooms(p).flatMap((r) => lightingOptions(r.project)).filter((o) => o.name === name).map((o) => `${lightWords[o.kind] ?? 'LED lighting'} (${o.cabs.length === 1 ? o.cabs[0].name : `${o.cabs.map((c) => c.name).join(', ').replace(/, ([^,]*)$/, ' and $1')}`})`);
    const pieces = [...furnitureOf(p).filter((t) => t.option?.trim() === name).map(tableScope), ...bedsOf(p).filter((b) => b.option?.trim() === name).map(bedScope), ...casesOf(p).filter((c) => c.option?.trim() === name).map(caseScope)]
      .map((x) => x.replace(/^[^:]*:\s*/, '')).map((x) => x.charAt(0).toUpperCase() + x.slice(1));
    if (p.ladder?.on && p.ladder.option?.trim() === name) pieces.push(ladderScope(p));
    const share = isAuto(p) && price > 0 ? autoSchedule(price, splitFor(withOptions(p, [name])))[0].amount / price : undefined;
    return { id: optionId(name), label: name, price, items: [...cabItems, ...pieces, ...lights, ...extras], ...(share != null ? { share } : {}) };
  });
}

const noun = (c: Cabinet) => c.island ? (c.islandSides === 2 ? 'Island with fronts on both sides' : 'Island')
  : fridgeBelow(c) ? 'Refrigerator surround with a cabinet above'
  : c.kind === 'base' ? 'Base cabinet' : c.kind === 'wall' ? 'Wall cabinet' : c.kind === 'tall' ? 'Tall cabinet' : '';

/** Said once under Materials & finishes, so left out of each line. */
const covered = [/^approx/i, /plywood interior with/i, /^(paint|stain) grade$/i, /^built-in opening for owner's refrigerator$/i, /^freestanding island/i];

/** One cabinet in plain words: what it is, its approximate size, and what it has. */
export function plainItem(c: Cabinet, p: Project): string {
  // Your own wording for this cabinet on the Quote tab goes on the proposal as you wrote it
  const mine = p.quote?.scopeText?.[c.id];
  if (mine != null) return mine.replace(/^[A-Z]{1,3}\d{1,3}:\s*/, '').trim();
  const text = scopeLine(c, p).replace(/^[^:]+:\s*/, '');
  // Its size, as on the Word quotes: approx 36"W x 34-1/2"H x 24"D
  const size = text.match(/approx\.?:?\s*([\d”"'\-\s/.]+W\s*x\s*[\d”"'\-\s/.]+H(?:\s*x\s*[\d”"'\-\s/.]+D)?)/i)?.[1]?.replace(/\s+/g, ' ').trim();
  const bits = text.split('; ')
    .map((b) => b.replace(/,?\s*approx\.?\s*[\d”"'\-\s/xWHD.]+(thick)?/gi, '').replace(/\s*\(approx [^)]*\)/gi, '')
      .replace(/ with dovetail drawer boxes and soft close slides/, '').replace(/\boverlay (doors?)\b/, '$1').replace(/\binset (doors?)\b/, '$1').trim())
    .filter((b) => b && !covered.some((r) => r.test(b)));
  const n = noun(c);
  // Pilasters, shelves and mantels name themselves in their first phrase
  const [first, ...rest] = n ? [n, ...bits] : bits;
  // The finish said on every line, so no one reads "maple" and pictures it natural
  const fin = finishWord(p, c);
  const head = first ? `${first}, ${fin}${size ? `, approx. ${size}` : ''}` : first;
  return rest.length ? `${head}: ${rest.join('; ')}` : head ?? '';
}

/** Cabinets in plain words, identical ones counted together. */
function plainItems(p: Project, cabs: Cabinet[]): string[] {
  const counts = new Map<string, number>();
  for (const c of cabs) { const t = plainItem(c, p); if (t) counts.set(t, (counts.get(t) ?? 0) + 1); }
  return [...counts].map(([t, n]) => (n > 1 ? countItem(t, n) : t));
}
const countItem = (t: string, n: number) => `(${n}) ${t.replace(/^([^:]*?)\bcabinet\b/, '$1cabinets').replace(/^Pilaster\b/, 'Pilasters')}`;

/** Where each cabinet is, as a customer would say it: by wall, with islands on their own. */
function areaOf(c: Cabinet): string {
  if (c.area?.trim()) return c.area.trim();
  if (c.island) return 'Island';
  return wallNames[c.wall as WallId];
}

/** Everything the customer reads before signing. */
export function proposalSummary(p: Project): ProposalSummary {
  const rooms = jobRooms(p);
  if (rooms.length > 1) {
    // Room by room, each under its name (and its walls, when it has cabinets on more than one)
    const each = rooms.map((r) => ({ r, base: withOptions(r.project) }));
    const areas = each.flatMap(({ r, base }) => {
      const groups = new Map<string, Cabinet[]>();
      for (const c of base.cabinets) groups.set(areaOf(c), [...(groups.get(areaOf(c)) ?? []), c]);
      const list = [...groups].map(([title, cabs]) => ({ title: groups.size > 1 ? `${r.name}, ${title.charAt(0).toLowerCase()}${title.slice(1)}` : r.name, items: plainItems(base, cabs) }));
      const ceiling = cofferScope(base);
      if (ceiling) list.push({ title: `${r.name}, coffered ceiling`, items: [ceiling.charAt(0).toUpperCase() + ceiling.slice(1)] });
      return list.filter((a) => a.items.length);
    });
    // The job as a whole: every room's cabinets for the finishing and materials
    const all: Project = { ...withOptions(p), rooms: undefined, cabinets: each.flatMap((e) => e.base.cabinets) };
    const extras = [...(all.quote?.extras ?? []).filter((e) => !isInterior(e)).map((e) => e.label), ...(all.quote?.electrician ? [electricianScopeOf(quoteOf(all))] : []), ...(all.quote?.scopeExtra ?? [])].filter((x) => x?.trim());
    const interior = (all.quote?.extras ?? []).filter(isInterior).map(extraScope);
    const tables = furnitureOf(all).map((t) => { const x = tableScope(t).replace(/^[^:]*:\s*/, ''); return x.charAt(0).toUpperCase() + x.slice(1); });
    if (tables.length) areas.push({ title: furnitureOf(all).length === 1 ? furnitureOf(all)[0].name || 'Furniture' : 'Furniture', items: tables });
    for (const b of bedsOf(all)) { const x = bedScope(b).replace(/^[^:]*:\s*/, ''); areas.push({ title: b.name || 'Bed', items: [x.charAt(0).toUpperCase() + x.slice(1)] }); }
    for (const c of casesOf(all)) { const x = caseScope(c).replace(/^[^:]*:\s*/, ''); areas.push({ title: c.name || 'Furniture', items: [x.charAt(0).toUpperCase() + x.slice(1)] }); }
    if (all.cabinets.length) areas.push({ title: 'Finishing', items: finishingItems(all) });
    if (interior.length) areas.push({ title: 'Interior work', items: interior });
    if (extras.length) areas.push({ title: 'Also included', items: extras });
    return { areas, materials: materialsOf(all.cabinets.length ? all : { ...p, rooms: undefined, cabinets: rooms.flatMap((r) => r.project.cabinets) }), options: optionPrices(p) };
  }
  const base = withOptions(p);
  const groups = new Map<string, Cabinet[]>();
  for (const c of base.cabinets) groups.set(areaOf(c), [...(groups.get(areaOf(c)) ?? []), c]);
  let areas = [...groups].map(([title, cabs]) => ({ title, items: plainItems(base, cabs) }));
  if (p.proposalCombine && groups.size > 1) {
    // Built alike on more than one wall: said once, under the first, with how many go where
    const where = new Map<string, { title: string; n: number }[]>();
    for (const [title, cabs] of groups) for (const c of cabs) {
      const t = plainItem(c, base); if (!t) continue;
      const list = where.get(t) ?? []; const hit = list.find((x) => x.title === title);
      if (hit) hit.n++; else list.push({ title, n: 1 });
      where.set(t, list);
    }
    const said = new Set<string>();
    areas = [...groups].map(([title, cabs]) => {
      const items: string[] = [];
      const seen = new Set<string>();
      for (const c of cabs) {
        const t = plainItem(c, base);
        if (!t || seen.has(t)) continue;
        seen.add(t);
        const list = where.get(t)!;
        const n = list.reduce((s, x) => s + x.n, 0);
        if (list.length < 2) { items.push(n > 1 ? countItem(t, n) : t); continue; }
        if (said.has(t)) continue;
        said.add(t);
        items.push(`${countItem(t, n)} (${list.map((x) => `${x.n} ${/wall$/i.test(x.title) ? `on the ${x.title.toLowerCase()}` : `in ${x.title}`}`).join(', ')})`);
      }
      return { title, items };
    }).filter((a) => a.items.length);
  }
  const extras = [...(base.quote?.extras ?? []).filter((e) => !isInterior(e)).map((e) => e.label), ...(base.quote?.electrician ? [electricianScopeOf(quoteOf(base))] : []), ...(base.quote?.scopeExtra ?? [])].filter((x) => x?.trim());
  const interior = (base.quote?.extras ?? []).filter(isInterior).map(extraScope);
  // Tables and the ceiling, each under its own heading, in the same words as the scope of work
  const tables = furnitureOf(base).map((t) => { const x = tableScope(t).replace(/^[^:]*:\s*/, ''); return x.charAt(0).toUpperCase() + x.slice(1); });
  if (tables.length) areas.push({ title: furnitureOf(base).length === 1 ? furnitureOf(base)[0].name || 'Furniture' : 'Furniture', items: tables });
  for (const b of bedsOf(base)) { const x = bedScope(b).replace(/^[^:]*:\s*/, ''); areas.push({ title: b.name || 'Bed', items: [x.charAt(0).toUpperCase() + x.slice(1)] }); }
  for (const c of casesOf(base)) { const x = caseScope(c).replace(/^[^:]*:\s*/, ''); areas.push({ title: c.name || 'Furniture', items: [x.charAt(0).toUpperCase() + x.slice(1)] }); }
  if (base.ladder?.on) areas.push({ title: 'Rolling library ladder', items: [ladderScope(base)] });
  const ceiling = cofferScope(base);
  if (ceiling) areas.push({ title: 'Coffered ceiling', items: [ceiling.charAt(0).toUpperCase() + ceiling.slice(1)] });
  if (base.cabinets.length) areas.push({ title: 'Finishing', items: finishingItems(base) });
  if (interior.length) areas.push({ title: 'Interior work', items: interior });
  if (extras.length) areas.push({ title: 'Also included', items: extras });
  // Everything offered as options: the materials are those of what's offered
  return { areas, materials: materialsOf(base.cabinets.length ? base : p), options: optionPrices(p) };
}

/** The cases' plywood in words, saying which cabinets get which when they differ (birch bases, red oak bookcases). */
function plywoodInteriors(p: Project): string {
  const job = p.settings.plywood ?? 'Prefinished birch';
  const words = (ply: string, rest = '') => `${ply.toLowerCase()} plywood interiors${rest}${/prefinished/i.test(ply) ? ' (clear factory finish inside)' : ''}`;
  const cabs = p.cabinets.filter((c) => c.kind === 'base' || c.kind === 'wall' || c.kind === 'tall');
  const groups = new Map<string, Cabinet[]>();
  for (const c of cabs) { const ply = c.overrides?.plywood ?? job; groups.set(ply, [...(groups.get(ply) ?? []), c]); }
  if (groups.size <= 1) return words([...groups.keys()][0] ?? job);
  const kindWord = { base: 'base cabinets', wall: 'upper cabinets', tall: 'tall cabinets' } as const;
  const who = (list: Cabinet[]) => {
    const kinds = [...new Set(list.map((c) => c.kind))] as ('base' | 'wall' | 'tall')[];
    // A whole kind in one plywood is said by kind; otherwise by cabinet name
    return kinds.every((k) => cabs.filter((c) => c.kind === k).every((c) => list.includes(c))) ? kinds.map((k) => kindWord[k]).join(' and ') : list.map((c) => c.name).join(', ');
  };
  return [...groups].map(([ply, list]) => words(ply, ` for the ${who(list)}`)).join('; ');
}

/** Materials and finishes, in a few lines. */
export function materialsOf(p: Project): { label: string; value: string }[] {
  // Cabinetry's specifications only where there's cabinetry (any room); furniture gets its own
  const cabinetry = jobRooms(p).some((r) => r.project.cabinets.length > 0 || (r.project.panels ?? []).length > 0);
  return [...(cabinetry ? cabinetryMaterials(p) : []), ...furnitureMaterials(p, cabinetry)];
}

/** Furniture's wood, finish and construction, piece by piece where they differ. */
export function furnitureMaterials(p: Project, withCabinetry = false): { label: string; value: string }[] {
  const tables = furnitureOf(p), beds = bedsOf(p), cases = casesOf(p);
  const pieces = [...tables.map((t) => ({ name: t.name, wood: `solid ${t.species.toLowerCase()}`, finish: t.finish })),
    ...[...beds, ...cases].map((x) => ({ name: x.name, wood: x.grade === 'solid' ? `solid ${x.species.toLowerCase()}` : x.grade === 'stain' ? `${x.species.toLowerCase()} veneer plywood with solid ${x.species.toLowerCase()} edges and frames` : 'paint-grade birch plywood and poplar', finish: x.finish }))];
  if (!pieces.length) return [];
  const each = (f: (x: (typeof pieces)[number]) => string) => { const v = pieces.map(f); return new Set(v).size === 1 ? v[0].charAt(0).toUpperCase() + v[0].slice(1) : pieces.map((x, i) => `${x.name}: ${v[i]}`).join('; '); };
  const pre = withCabinetry ? 'Furniture ' : '';
  const out = [
    { label: `${pre}wood`.replace(/^./, (c) => c.toUpperCase()), value: each((x) => x.wood) },
    { label: `${pre}finish`.replace(/^./, (c) => c.toUpperCase()), value: each((x) => (x.finish === 'painter' ? 'finished by others' : `${tableFinishLabel[x.finish].replace(' (shop)', '').toLowerCase()}, applied in the shop`)) },
  ];
  const joined = tables.filter((t) => !t.metal && t.base === 'legs');
  if (joined.length) out.push({ label: `${pre}construction`.replace(/^./, (c) => c.toUpperCase()), value: joined.map((t) => `${joined.length > 1 ? `${t.name}: ` : ''}${({ 'mortise-tenon': 'mortise-and-tenon', 'loose-tenon': 'loose-tenon (Domino-style)', dowel: 'doweled', 'pocket-screw': 'screwed and blocked' } as const)[t.joinery ?? 'mortise-tenon']} base; top held with ${topAttachLabel[t.topAttach ?? 'buttons'].toLowerCase()} so it can move with the seasons`).join('; ') });
  return out;
}

function cabinetryMaterials(p: Project): { label: string; value: string }[] {
  const s = p.settings;
  const style = styleById(s.doorStyleId);
  const material = style.line === 'MDF' ? 'MDF' : s.doorMaterial;
  const out: { label: string; value: string }[] = [];
  const doors = p.cabinets.some((c) => c.rows.some((r) => r.type === 'doors' || r.covered));
  const drawers = p.cabinets.some((c) => c.rows.some((r) => r.type === 'drawer'));
  // The style by name only: the bead code ("5pc - C") is the door maker's catalog number
  if (doors || drawers) out.push({ label: doors && drawers ? 'Doors & drawer fronts' : doors ? 'Doors' : 'Drawer fronts', value: `${style.name}, ${material.toLowerCase()}, ${s.doorMount === 'inset' ? 'inset' : 'overlay'}` });
  const when = p.quote?.paintWhen === 'site' ? ', finished on site after install' : p.quote?.paintWhen === 'none' ? '; painting by others' : '';
  const pc = p.finishes.named?.paint;
  out.push({ label: 'Finish', value: (s.finish !== 'stain' && pc ? `Paint grade, painted ${colorText(pc)}${p.finishes.paintSheen ? `, ${p.finishes.paintSheen.toLowerCase()} finish` : ''} (proposed; the final color and sheen are your choice, confirmed before finishing)` : s.finish === 'stain' ? `Stain grade ${s.woodSpecies.toLowerCase()}, ${stainCoatOf(p) === 'clear' ? 'clear coated to keep its natural color' : 'stained in your choice of color and clear coated'}, sheen of your choice` : 'Paint grade, painted in your choice of color and sheen') + when });
  for (const a of accentFinishes(p)) out.push({ label: `Accent finish: ${a.label}`, value: a.value });
  const pg = paintGradeNote(p);
  if (pg) out.push({ label: 'About paint grade', value: pg });
  // Color samples: painted samples to try on site, a few included, more at a set price
  if (s.finish !== 'stain' && p.quote?.paintWhen !== 'none') {
    const free = p.quote?.samplesFree ?? 2, each = p.quote?.samplePrice ?? 15;
    const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][free] ?? String(free);
    out.push({ label: 'Color samples', value: `${words} large peel-and-stick color sample${free === 1 ? '' : 's'} (about 9" × 15", painted in the actual paint) ${free === 1 ? 'is' : 'are'} included to try in your space; additional samples are $${each} each` });
  }
  out.push({ label: 'Construction', value: `${s.construction === 'frameless' ? 'Frameless' : 'Face frame'} cabinets with ${plywoodInteriors(p)}` });
  if (p.cabinets.some((c) => c.rows.some((r) => r.type === 'drawer'))) out.push({ label: 'Drawers', value: 'Dovetail drawer boxes on soft-close, full-extension slides' });
  if (doors) out.push({ label: 'Hinges', value: 'Soft-close, adjustable' });
  if (doors) out.push({ label: 'Knobs & pulls', value: hardwareScope(p).join('; ') });
  const crown = p.cabinets.map((c) => profileByNum(c.crown)).find(Boolean);
  if (crown) out.push({ label: 'Mouldings', value: `Crown moulding${p.cabinets.some((c) => c.baseMold) ? ' and base moulding' : ''} (${customerProfile(crown)})` });
  if (p.cabinets.some((c) => c.countertop && c.topKind === 'wood')) out.push({ label: 'Tops', value: `Solid ${s.woodSpecies.toLowerCase()}` });
  else if (p.cabinets.some((c) => c.countertop && c.topKind === 'paint')) out.push({ label: 'Tops', value: 'Paint grade, painted with the cabinets' });
  if (p.cabinets.some((c) => c.cushion)) out.push({ label: 'Cushions', value: 'Custom seat cushions, fabric to be selected' });
  return out;
}

/** Every item offered as an option and nothing in the base: the client picks what they want, and the total is what they pick. */
export const pickOnly = (p: Project): boolean => optionNames(p).length > 0 && priceQuote(withOptions(p)).total <= 0;

/**
 * With every item an option, the exact total for each combination the client could tick (up to six
 * items: 63 combinations). Done together, items share the drawings and setup, the load-in, the
 * finisher's visit and the sheets, so a combination costs less than its prices added up. Keyed by the
 * options' ids, sorted and joined with "+"; rounded to $10 like the option prices.
 */
export function pickCombos(p: Project): Record<string, number> {
  const names = optionNames(p);
  if (!names.length || names.length > 6) return {};
  const out: Record<string, number> = {};
  const each = new Map(optionPrices(p).map((o) => [o.id, o.price]));
  for (let m = 1; m < 1 << names.length; m++) {
    const pick = names.filter((_, i) => m & (1 << i));
    if (pick.length < 2) continue;
    const key = pick.map(optionId).sort().join('+');
    // Never more than the items' own prices added up (rounding can push it $10 over)
    const sum = pick.reduce((t, n) => t + (each.get(optionId(n)) ?? 0), 0);
    out[key] = Math.min(sum, Math.round(priceQuote(withOptions(p, pick)).total / 10) * 10);
  }
  return out;
}
