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
export function revChanges(base: Record<string, string> | undefined, p: Project): { lines: string[]; tags: string[]; /** The changed cabinets' permanent ids (removed ones included), for references that survive renames. */ ids: string[] } {
  if (!base) return { lines: [], tags: [], ids: [] };
  const lines: string[] = [], tags: string[] = [], ids: string[] = [];
  // A snapshot from before cabinets were keyed by id is matched by tag, as it was taken
  const byId = Object.keys(base).some((k) => k.startsWith(ID));
  const keyOf = (c: Cabinet) => (byId ? ID + c.id : c.name);
  const now = new Set(p.cabinets.map(keyOf));
  for (const c of p.cabinets) {
    const was = base[keyOf(c)];
    if (was == null) { lines.push(`${c.name} added`); tags.push(c.name); ids.push(c.id); continue; }
    if (was === cabKey(c)) continue;
    let old: Cabinet | null = null;
    try { old = JSON.parse(was) as Cabinet; } catch { /* unreadable: say it changed */ }
    // Renamed and nothing else
    if (old && old.name !== c.name && was === cabKey({ ...c, name: old.name })) { lines.push(`${old.name} renamed ${c.name}`); tags.push(c.name); ids.push(c.id); continue; }
    const size = old ? sizeWords(old, c) : [];
    const moved = old && (old.wall !== c.wall || Math.abs(old.offset - c.offset) > 1 / 64 || Math.abs(old.elevation - c.elevation) > 1 / 64);
    const rows = old && JSON.stringify(old.rows.map((r) => ({ ...r, id: undefined }))) !== JSON.stringify(c.rows.map((r) => ({ ...r, id: undefined })));
    const what = [...size, ...(rows ? ['doors, drawers or shelves'] : []), ...(moved && !size.length ? ['moved'] : [])];
    const renamed = old && old.name !== c.name ? ` (was ${old.name})` : '';
    lines.push(`${c.name}${renamed} ${what.length ? what.join(', ') : 'construction or trim changed'}`);
    tags.push(c.name);
    ids.push(c.id);
  }
  for (const key of Object.keys(base)) {
    if (key === ROOM_KEY || now.has(key)) continue;
    let name = key;
    if (key.startsWith(ID)) { try { name = (JSON.parse(base[key]) as Cabinet).name; } catch { name = 'A cabinet'; } }
    lines.push(`${name} removed`);
    if (key.startsWith(ID)) ids.push(key.slice(ID.length));
  }
  if (base[ROOM_KEY] != null && base[ROOM_KEY] !== revSnapshot(p)[ROOM_KEY]) lines.push('Room, finishes or other work changed');
  return { lines, tags, ids };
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

/* ---------- Revisions issued for the whole job ---------- */

/** One revision issued across every room's drawings: the same number everywhere, what changed in each. */
export interface DrawingIssue {
  rev: number;
  date: string;
  at: number;
  note: string;
  /** Each room: what changed there, its cabinets by tag (as marked) and by permanent id. */
  rooms: { id: string; name: string; lines: string[]; tags: string[]; ids: string[] }[];
  /** The job's design fingerprint as issued, and the alternative it was, when there are several. */
  fingerprint: string;
  altId?: string; altName?: string;
  /** Where the issued sets were kept (the client's Dropbox folder), when they were saved. */
  saved?: string[];
}

/** What a job-wide revision would list: every room's changes since its drawings last went out. */
export function jobRevisionPlan(p: Project): { rev: number; rooms: DrawingIssue['rooms'] } {
  const rooms = jobRooms(p);
  const rev = Math.max(0, ...rooms.map((r) => r.project.drawings?.rev ?? 0), ...(p.drawingIssues ?? []).map((i) => i.rev)) + 1;
  return { rev, rooms: rooms.map((r) => { const ch = revChanges(r.project.drawings?.revBase, r.project); return { id: r.id, name: r.name, lines: ch.lines, tags: ch.tags, ids: ch.ids }; }) };
}

/**
 * Issue a revision across the whole job: every room's drawings go to the same revision number, each
 * with its own changes listed and marked (a room with none says so), each room's copy of the design is
 * kept for the next one, and the issue is recorded on the job with stable cabinet ids. The note, when
 * given, heads every room's list.
 */
export function issueJobRevision(p: Project, note: string, fingerprint: string, alt: { altId?: string; altName?: string } = {}, at = Date.now()): Project {
  const plan = jobRevisionPlan(p);
  const date = revDate();
  const roomsNow = jobRooms(p);
  const issue: DrawingIssue = { rev: plan.rev, date, at, note: note.trim(), rooms: plan.rooms, fingerprint, ...alt };
  const drawingsFor = (roomId: string) => {
    const r = roomsNow.find((x) => x.id === roomId)!;
    const mine = plan.rooms.find((x) => x.id === roomId)!;
    const d = r.project.drawings;
    const lines = [...(note.trim() ? [note.trim()] : []), ...(mine.lines.length ? mine.lines : ['No changes in this room'])];
    return { ...d, paper: d?.paper ?? 'tabloid', rev: plan.rev, notes: d?.notes ?? '', revisions: [...(d?.revisions ?? []), { rev: plan.rev, date, note: lines.join('\n'), tags: mine.tags }], revBase: revSnapshot(r.project) } as Project['drawings'];
  };
  const active = roomsNow.find((r) => !p.rooms?.some((x) => x.id === r.id))?.id ?? roomsNow[0].id;
  return {
    ...p,
    drawings: drawingsFor(active),
    rooms: p.rooms?.map((r) => ({ ...r, drawings: drawingsFor(r.id) })),
    drawingIssues: [...(p.drawingIssues ?? []), issue],
  };
}
