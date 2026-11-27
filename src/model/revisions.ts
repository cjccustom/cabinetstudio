// Drawing revisions: what changed since the set last went out, so a revised set says so the way
// architects' and the design programs' sets do: a revision list on the cover and a numbered
// triangle beside every cabinet that changed.
import type { Cabinet, Project } from './types';
import { fmt } from '../units';
import { jobRooms } from './rooms';

export interface Revision {
  rev: number;
  /** MM/DD/YYYY */
  date: string;
  /** What changed, a line each, as it prints. */
  note: string;
  /** Cabinet tags that changed, marked on the drawings. */
  tags: string[];
}

/** Everything about a cabinet that shows on the drawings, without its ids. */
function cabKey(c: Cabinet): string {
  return JSON.stringify({ ...c, id: undefined, rows: c.rows.map((r) => ({ ...r, id: undefined })) });
}
const ROOM_KEY = '·room';

/** Snapshot keys for cabinets are their permanent id behind this mark; older snapshots used the tag. */
const ID = '#';

/** The design as it went out: each cabinet by its permanent id (a rename or a repeated tag can't confuse it), plus the room and everything that isn't a cabinet. */
export function revSnapshot(p: Project): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of p.cabinets) out[ID + c.id] = cabKey(c);
  // Only what's drawn: the room and the work that isn't a cabinet, not prices, client or portal state
  const drawn = { room: p.room, settings: p.settings, finishes: p.finishes, panels: p.panels, openings: p.openings, roomTrim: p.roomTrim, wallFinishes: p.wallFinishes, lights: p.lights, floor: p.floor, profiles: p.profiles, details: p.details, furniture: p.furniture, beds: p.beds, cases: p.cases, ceiling: p.ceiling, ladder: p.ladder, cabLighting: p.cabLighting };
  out[ROOM_KEY] = JSON.stringify(drawn);
  return out;
}

const sizeWords = (a: Cabinet, b: Cabinet) => (['width', 'height', 'depth'] as const)
  .filter((k) => Math.abs(a[k] - b[k]) > 1 / 64)
  .map((k) => `${k} ${fmt(a[k])} to ${fmt(b[k])}`);

/** What changed from the snapshot to now, a line each, and the cabinet tags to mark. */
export function revChanges(base: Record<string, string> | undefined, p: Project): { lines: string[]; tags: string[] } {
  if (!base) return { lines: [], tags: [] };
  const lines: string[] = [], tags: string[] = [];
  // A snapshot from before cabinets were keyed by id is matched by tag, as it was taken
  const byId = Object.keys(base).some((k) => k.startsWith(ID));
  const keyOf = (c: Cabinet) => (byId ? ID + c.id : c.name);
  const now = new Set(p.cabinets.map(keyOf));
  for (const c of p.cabinets) {
    const was = base[keyOf(c)];
    if (was == null) { lines.push(`${c.name} added`); tags.push(c.name); continue; }
    if (was === cabKey(c)) continue;
    let old: Cabinet | null = null;
    try { old = JSON.parse(was) as Cabinet; } catch { /* unreadable: say it changed */ }
    // Renamed and nothing else
    if (old && old.name !== c.name && was === cabKey({ ...c, name: old.name })) { lines.push(`${old.name} renamed ${c.name}`); tags.push(c.name); continue; }
    const size = old ? sizeWords(old, c) : [];
    const moved = old && (old.wall !== c.wall || Math.abs(old.offset - c.offset) > 1 / 64 || Math.abs(old.elevation - c.elevation) > 1 / 64);
    const rows = old && JSON.stringify(old.rows.map((r) => ({ ...r, id: undefined }))) !== JSON.stringify(c.rows.map((r) => ({ ...r, id: undefined })));
    const what = [...size, ...(rows ? ['doors, drawers or shelves'] : []), ...(moved && !size.length ? ['moved'] : [])];
    const renamed = old && old.name !== c.name ? ` (was ${old.name})` : '';
    lines.push(`${c.name}${renamed} ${what.length ? what.join(', ') : 'construction or trim changed'}`);
    tags.push(c.name);
  }
  for (const key of Object.keys(base)) {
    if (key === ROOM_KEY || now.has(key)) continue;
    let name = key;
    if (key.startsWith(ID)) { try { name = (JSON.parse(base[key]) as Cabinet).name; } catch { name = 'A cabinet'; } }
    lines.push(`${name} removed`);
  }
  if (base[ROOM_KEY] != null && base[ROOM_KEY] !== revSnapshot(p)[ROOM_KEY]) lines.push('Room, finishes or other work changed');
  return { lines, tags };
}

/**
 * A short fingerprint of everything that's drawn and built (cabinets, room, finishes, the other work),
 * not prices, client or portal state. Kept when a proposal is published and when a job is released, so
 * a design that changes afterwards says so.
 */
export function designFingerprint(p: Project): string {
  const rooms = jobRooms(p);
  const flat = (snap: Record<string, string>) => Object.keys(snap).sort().map((k) => `${k}=${snap[k]}`).join('\n');
  // One room: the snapshot as it always was (fingerprints kept before rooms counted still match).
  // Several: every room, in id order, so it's the same whichever room is on screen and any room's edit shows.
  // With alternatives, which one it is counts too: approving or releasing one doesn't cover another
  const alt = p.alts?.length ? `@alt ${p.altId ?? 'alt-1'}\n` : '';
  const text = alt + (rooms.length < 2 ? flat(revSnapshot(p))
    : [...rooms].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((r) => `@room ${r.id} ${r.name}\n${flat(revSnapshot(r.project))}`).join('\n'));
  // Two FNV-1a passes with different seeds: 64 bits, plenty to tell designs apart
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x01000193 + 2) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export const revDate = () => new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
