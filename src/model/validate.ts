// One place that says whether a design can be built and ordered. Every check reports a level:
//   block: impossible or unsafe (a negative opening, a front taller than its cabinet, a dado through the
//          plywood). Eagle requests, the hardware order and the CNC files are held back until it's fixed.
//   warn:  probably wrong or incomplete; shown, and the work can go ahead.
//   info:  worth knowing; nothing to fix.
// The layout checks that already existed (findIssues and friends) are folded in as warnings, unchanged.
import { hardwareOrder } from './hardware';
import type { Cabinet, Project } from './types';
import { buildParts, eff, layoutRows, MIN_TOP_RAIL_REVEAL, rowOpenings, tallTopRail, topRailSection } from './parts';
import { findIssues, resolveEnds } from './layout';
import { jobRooms } from './rooms';
import { openingIssues } from './room';
import { ladderIssues } from './ladder';
import { doorSwingIssues } from './doorSwing';
import { hingeHoles } from './eagle';
import { assemblyIssues } from './assembly';
import { fmt } from '../units';

export type CheckLevel = 'block' | 'warn' | 'info';
/** What a check holds back when it blocks. */
export type CheckArea = 'design' | 'hardware' | 'cnc';
export interface Check { level: CheckLevel; area: CheckArea; message: string; cabinetId?: string; room?: string; code?: 'top-rail-reveal' }

const EPS = 1 / 64;
/** How far a door or drawer front may run past its cabinet (overlay at the ends and bottom). */
const FRONT_OVER = 1.5;
/** Scribes wider than this are flagged: a filler is usually the better answer. */
const WIDE_SCRIBE = 4;
/** Cabinets without face rows of their own. */
const NO_ROWS = new Set(['pilaster', 'shelf', 'mantel']);

/** The size checks for one cabinet: openings, rows, parts and orders that can't be built. */
export function cabinetChecks(p: Project, c: Cabinet): Check[] {
  const out: Check[] = [];
  const at = (level: CheckLevel, message: string, area: CheckArea = 'design') => out.push({ level, area, message: `${c.name}: ${message}`, cabinetId: c.id });
  if (!(c.width > 0) || !(c.height > 0) || !(c.depth > 0)) { at('block', `width, height and depth all have to be more than 0 (${fmt(c.width)} × ${fmt(c.height)} × ${fmt(c.depth)}).`); return out; }
  const s = eff(c, p.settings);
  let parts;
  try { parts = buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c)); } catch (e) { at('block', `its parts couldn’t be worked out (${(e as Error).message}).`); return out; }

  const rail = s.construction === 'frameless' ? undefined : topRailSection(parts);
  if (rail) {
    const blockRail = (message: string) => out.push({ level: 'block', area: 'design', code: 'top-rail-reveal', message: `${c.name}: ${message}`, cabinetId: c.id });
    if (!(rail.reveal >= MIN_TOP_RAIL_REVEAL - 1e-6)) {
      const fix = tallTopRail(c, s)
        ? 'Increase Top rail lap to at least 1/2″.'
        : 'Use a wider top rail or thinner actual case stock to keep the case top flush.';
      blockRail(`the top rail must reach at least 1/2″ below the underside of the case top. ${fix}`);
    }
    if (tallTopRail(c, s) && rail.outside >= rail.railTop - 1e-6) {
      blockRail('the extended rail needs to stand above the case top. Reduce the lap or use a taller rail.');
    }
  }

  if (!NO_ROWS.has(c.kind) && c.rows.length) {
    const L = layoutRows(c, p.settings);
    if (L.leftover < -EPS) at('block', `the face rows add up to ${fmt(-L.leftover)} more than the cabinet has room for.`);
    else if (L.rows.some((r) => r.height <= EPS)) at('block', `the set row heights leave ${L.rows.filter((r) => r.height <= EPS).length === 1 ? 'a row' : 'rows'} with no height: the rows add up to more than the cabinet has room for.`);
    const open = rowOpenings(c, p.settings, parts);
    if (open.some((o) => o.w <= EPS)) at('block', `the openings come to ${fmt(Math.min(...open.map((o) => o.w)))} wide: the scribes and stiles take up the whole width.`);
  }
  for (const side of ['Left', 'Right'] as const) {
    const sc = side === 'Left' ? c.scribeLeft ?? 0 : c.scribeRight ?? 0;
    if (sc < -EPS) at('block', `${side.toLowerCase()} scribe is negative (${fmt(sc)}).`);
    else if (sc > WIDE_SCRIBE) at('warn', `${side.toLowerCase()} scribe is ${fmt(sc)}; a filler is usually better than a scribe that wide.`);
  }
  if (s.dadoDepth >= s.boxActualThickness - EPS) at('block', `dados ${fmt(s.dadoDepth)} deep in ${fmt(s.boxActualThickness)} case sides would go through.`, 'cnc');

  const seen = new Set<string>();
  const once = (level: CheckLevel, msg: string, area: CheckArea = 'design') => { if (!seen.has(msg)) { seen.add(msg); at(level, msg, area); } };
  for (const part of parts) {
    if (part.cut && (!(part.length > EPS) || !(part.width > EPS))) once('block', `${part.name.toLowerCase()} comes out ${fmt(part.length)} × ${fmt(part.width)}, too small to cut.`);
    const o = part.order;
    if (!o) continue;
    const what = o.item === 'drawerBox' ? 'drawer box' : o.item === 'drawerFront' ? 'drawer front' : o.item === 'endPanel' ? 'end panel' : 'door';
    if (!(o.w > EPS) || !(o.h > EPS)) { once('block', `a ${what} comes out ${fmt(o.w)} × ${fmt(o.h)}.`); continue; }
    if (o.item === 'drawerBox' && !((o.d ?? 0) > 0)) once('block', `the drawer box is too shallow for any slide length (${fmt(c.depth)} deep cabinet).`, 'hardware');
    if ((o.item === 'door' || o.item === 'drawerFront') && (o.h > c.height + FRONT_OVER || o.w > c.width + FRONT_OVER)) once('block', `a ${fmt(o.w)} × ${fmt(o.h)} ${what} is bigger than the ${fmt(c.width)} × ${fmt(c.height)} cabinet.`);
    if (o.item === 'drawerBox' && o.h > c.height) once('block', `a ${fmt(o.h)} tall drawer box is taller than the cabinet.`);
    if (o.item === 'door' && !/lift-up|bifold/.test(o.spec) && hingeHoles(o.h) === 0) once('warn', `a ${fmt(o.h)} tall door is too short for two hinges; check how it hangs.`, 'hardware');
  }
  return out;
}

/**
 * Results kept per project object. Every change to a design makes a new project object (the store
 * never edits one in place), so a cached result can't outlive the design it was worked out for; and
 * the checks read nothing but the project. Several panels asking about one design share one answer.
 */
const cache = new WeakMap<Project, Check[]>();
const cabCache = new WeakMap<Project, Map<Cabinet, Check[]>>();

/** cabinetChecks, kept per project and cabinet object (see the cache above). */
export function cabinetChecksCached(p: Project, c: Cabinet): Check[] {
  let m = cabCache.get(p);
  if (!m) { m = new Map(); cabCache.set(p, m); }
  let r = m.get(c);
  if (!r) { r = cabinetChecks(p, c); m.set(c, r); }
  return r;
}

/** Every check on the job, every room, most serious first. */
export function designChecks(p: Project): Check[] {
  const hit = cache.get(p);
  if (hit) return hit;
  const r = designChecksUncached(p);
  cache.set(p, r);
  return r;
}

function designChecksUncached(p: Project): Check[] {
  const out: Check[] = [];
  const rooms = jobRooms(p);
  out.push(...finishMaterialChecks(p, rooms.map((r) => r.project)));
  // Hardware that can't work as drawn blocks ordering and the release (the hardware order is the one authority on it)
  out.push(...hardwareChecks(p));
  for (const r of rooms) {
    const rp = r.project;
    const room = rooms.length > 1 ? r.name : undefined;
    for (const c of rp.cabinets) out.push(...(rp === p ? cabinetChecksCached(p, c) : cabinetChecks(rp, c)).map((x) => ({ ...x, room })));
    const old = [...findIssues(rp.room, rp.cabinets, rp.settings), ...openingIssues(rp), ...ladderIssues(rp), ...doorSwingIssues(rp)];
    // Shown as warnings, as before, except cases that collide: they can't be built, so they block
    for (const i of old) if (!i.echo) out.push({ level: (i as { level?: 'block' }).level ?? 'warn', area: 'design', message: i.message, cabinetId: i.cabinetId, room });
    // A placed assembly edited one cabinet at a time so its rules no longer hold
    for (const a of assemblyIssues(rp)) out.push({ level: 'warn', area: 'design', message: `Assembly ${a.name}: ${a.problems.join('; ')}. Set its overall width to put its rules back, or detach the cabinets that should go their own way.`, room });
  }
  // A design released for production is what's ordered and cut: with another alternative on screen,
  // nothing is ordered or machined from the screen until the released one is back (or released again)
  const rel = p.release?.released;
  if (rel?.altId && p.alts?.length && rel.altId !== (p.altId ?? 'alt-1')) out.push({ level: 'block', area: 'design', message: `On screen: ${p.altName?.trim() || 'Design A'}. Released for production: ${rel.altName ?? 'another alternative'}. Orders and machine files come from the released design: switch back to it, or release this one.` });
  const rank: Record<CheckLevel, number> = { block: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** What holds back Eagle requests and the hardware order ('design'), or the CNC files ('cnc'). */
export function blocking(checks: Check[], what: 'orders' | 'cnc'): Check[] {
  return checks.filter((c) => c.level === 'block' && (what === 'cnc' || c.area !== 'cnc'));
}

/**
 * The finish and what the doors are made of have to agree: a stained job drawn and rendered in its
 * wood, but with paint-grade (or another species') doors in the cut list, order and quote, would be
 * sold one way and built another. Changing the finish doesn't change the material by itself, so it's said.
 */
export function finishMaterialChecks(p: Project, rooms: Project[] = [p]): Check[] {
  const s = p.settings;
  const fronts = rooms.some((r) => r.cabinets.some((c) => c.rows.some((x) => x.type === 'doors' || x.type === 'drawer' || x.covered)));
  if (!fronts) return [];
  const dm = (s.doorMaterial || '').toLowerCase(), sp = (s.woodSpecies || '').toLowerCase().replace(/^hard\s+/, '');
  if (s.finish === 'stain') {
    if (/paint|mdf/.test(dm)) return [{ level: 'warn', area: 'design', message: `Stained ${sp}, but the doors and drawer fronts are set to ${dm}: the quote, cut list and door order follow the door material, the rendering follows the finish. Set the door material to ${sp} (Shop standards), or choose the finish again so the two match.` }];
    if (sp && dm && !dm.includes(sp.split(' ')[0])) return [{ level: 'warn', area: 'design', message: `Stained ${sp}, but the doors and drawer fronts are ${dm}. If that’s intended (a different species for the fronts), leave it; otherwise set the door material to ${sp}.` }];
  }
  return [];
}

/** Hardware that can't work on the cabinet as drawn, from the hardware order (every room): blocks ordering and release. Unpriced parts aren't here: they're prices, not design faults. */
export function hardwareChecks(p: Project): Check[] {
  return hardwareOrder(p).problems.filter((x) => x.kind === 'incompatible').map((x) => ({ level: 'block' as const, area: 'hardware' as const, message: x.text }));
}
