// W9 stage 2: room identity binding with the mobile exchange (owner decision 1).
//
// The exchange registry (identity.json in Cabinet Studio Exchange's workspace, Codex's workspace-identity.mjs)
// is the authority for where a room is: each location is a tuple of opaque IDs {propertyID, floorID, roomID}
// with the names people read. The desktop does not mint or derive any of those IDs. It keeps, in the
// project file, which of its rooms is which registry location: the tuple copied verbatim, with the names as
// they were when bound, so a file carried to another computer still knows. Every time the workspace is opened
// the binding is checked against the registry again (checkBinding), and the registry wins.
//
// Binding is explicit: a person picks the location for each room. Names only suggest (suggestLocation).
// Pure data, no exchange code: the model checks run it without the browser port.
import type { Project } from './types';
import { activeRoomId, roomTabs } from './rooms';
import { uid } from './defaults';

export interface Location { propertyID: string; floorID: string; roomID: string }
/** A registry room as identity.json has it (Codex's shape). */
export interface RegistryRoom { propertyName: string; floorName: string; roomName: string; location: Location; retired?: boolean }
export interface Registry { projectID?: string; authority?: string; locations: RegistryRoom[] }

/** What the project file keeps for one desktop room: the registry's tuple, verbatim, and its names when bound. */
export interface BoundPlace extends Location { propertyName: string; floorName: string; roomName: string; boundAt: string }
export interface ExchangeBinding {
  /** The exchange's authority and project ID for this job (the registry's; projectID is the design's projectId). */
  authority: string;
  projectID: string;
  /** Desktop room id → the location it is. */
  rooms: Record<string, BoundPlace>;
  /** Scans applied to the design (W9 stage 6), oldest first: what was taken from where, and why. */
  applications?: ScanApplication[];
}

/** One dimension's decision when a scan was applied: keep the design's, or take an exact field-verified reading. */
export interface AppliedDimension {
  subject: 'width' | 'depth' | 'height';
  action: 'keep-design' | 'use-verified';
  valueInches: number;
  reason: string | null;
  /** The verified reading taken (Codex's fieldObservation record, as read). */
  observationID?: string;
}

/**
 * Provenance of a scan applied to a room (W9 stage 6). The scan's own estimates and every field reading are
 * kept as they were, with their standing; nothing here counts as a manufacturing field check (release.measured).
 */
export interface ScanApplication {
  version: 1;
  id: string;
  kind: 'update-room' | 'new-room';
  roomId: string;
  at: string;
  location: Location;
  source: { returnFile: string; returnFingerprint?: string; scanID: string; scanRevisionID: string; jsonSHA256: string; issuedRevisionID: string; issuedFingerprint: string; captureSpace?: unknown };
  alignment: { id: string; mode: 'fit' | 'capture'; quarter: number; matrix: number[] };
  proposalSHA256: string;
  comparisonSHA256: string;
  actionSHA256: string;
  receiptSHA256?: string;
  /** The scan's estimates, as Codex gave them (meters and inches), standing 'estimated'. */
  estimates: { subject: string; valueMeters: number; valueInches: number; standing: 'estimated' }[];
  /** Every field reading compared, as read (verified or manual), with its source. */
  observations: unknown[];
  decisions: AppliedDimension[];
  /** Openings created from the scan (a new room): estimated, with the captured feature they came from. */
  openings?: { openingId: string; featureID: string; standing: 'estimated'; /** Per property: estimate, the scan's classification or assumed (CS-660). */ fields?: Partial<Record<string, string>> }[];
  /** Per dimension after the apply: the design's own value, an exact field-verified reading, or the scan's estimate (CS-660). */
  standing?: Partial<Record<'width' | 'depth' | 'height', 'design' | 'field-verified' | 'estimated'>>;
  /** A new room's properties that came from Cabinet Studio's defaults, not the scan (CS-660). */
  assumed?: string[];
  before: { room: { width: number; depth: number; height: number } | null; state: string };
  after: { room: { width: number; depth: number; height: number }; state: string };
}

export const ID = /^[A-Za-z0-9._:-]{1,128}$/;
/** The only exchange authority the desktop accepts (Codex's workspace.mjs writes it into identity.json and every manifest). */
export const AUTHORITY = 'cabinet-studio.desktop';
/** The id a one-room job reports before it has a stored one. Never kept as a bound room's identity. */
export const PLACEHOLDER_ROOM = 'room-1';
export const sameLocation = (a: Location, b: Location) => a.propertyID === b.propertyID && a.floorID === b.floorID && a.roomID === b.roomID;
const key = (l: Location) => `${l.propertyID}/${l.floorID}/${l.roomID}`;

export type BindingIssue =
  | { kind: 'project' | 'registry'; message: string }
  | { kind: 'unknown' | 'retired' | 'duplicate' | 'renamed' | 'orphan'; roomId: string; message: string };

/** Is this a well-formed location, in Codex's token rules? */
export function validLocation(l: unknown): l is Location {
  const v = l as Location;
  return !!v && [v.propertyID, v.floorID, v.roomID].every((x) => typeof x === 'string' && ID.test(x));
}

/**
 * Is this registry safe to bind against? Fails closed: anything malformed, foreign or conflicting is a problem.
 * Mirrors Codex's validateIdentity (workspace-identity.mjs) and adds what the desktop relies on, because Codex's
 * catalog skips validation when identity.json has no projectID. An empty list means usable.
 */
export function validateRegistry(r: unknown): string[] {
  const reg = r as Registry | null;
  if (!reg || typeof reg !== 'object') return ['The exchange registry is missing or unreadable.'];
  const out: string[] = [];
  if (reg.authority !== AUTHORITY) out.push('The exchange registry was not written by Cabinet Studio Exchange (wrong or missing authority).');
  if (typeof reg.projectID !== 'string' || !ID.test(reg.projectID)) out.push('The exchange registry has no valid project ID.');
  if (!Array.isArray(reg.locations)) return [...out, 'The exchange registry has no list of locations.'];
  const tuples = new Set<string>(), active = new Map<string, number>();
  reg.locations.forEach((room, i) => {
    const n = `Location ${i + 1}`;
    if (!room || typeof room !== 'object') { out.push(`${n} is not a location.`); return; }
    if (!validLocation(room.location)) { out.push(`${n} has a missing or malformed property, floor or room ID.`); return; }
    if (![room.propertyName, room.floorName, room.roomName].every((x) => typeof x === 'string' && x.trim())) out.push(`${n} is missing a property, floor or room name.`);
    if (room.retired !== undefined && typeof room.retired !== 'boolean') out.push(`${n} has an unreadable retired flag.`);
    const k = key(room.location);
    if (tuples.has(k)) out.push(`${room.roomName}: the same location is listed twice.`);
    tuples.add(k);
    if (room.retired !== true) active.set(room.location.roomID, (active.get(room.location.roomID) ?? 0) + 1);
  });
  for (const [roomID, n] of active) if (n > 1) out.push(`Room ${roomID} has ${n} current locations (conflicting registry).`);
  for (const room of reg.locations) if (room && validLocation(room.location) && !active.has(room.location.roomID)) { out.push(`${room.roomName}: a retired location with no current location for its room.`); break; }
  return out;
}

/** The registry, the job and its existing binding agree on authority and project; the reason when they don't. */
function sameProject(p: Project, registry: Registry): string | undefined {
  if (!p.projectId) return 'Save the job first: it needs its permanent project ID.';
  const bad = validateRegistry(registry);
  if (bad.length) return `The exchange registry can’t be used: ${bad[0]}`;
  if (registry.projectID !== p.projectId) return 'This exchange workspace belongs to another project.';
  if (p.exchange && (p.exchange.authority !== AUTHORITY || p.exchange.projectID !== registry.projectID)) return 'This job is already bound to a different exchange project.';
  return undefined;
}

/**
 * Bind a desktop room to a registry location. Refused (with the reason) when the registry belongs to another
 * project, the location is retired or malformed, or another room of this job already is that location.
 */
export function bindRoom(p: Project, roomId: string, registry: Registry, place: RegistryRoom, at = new Date().toISOString()): { project: Project } | { error: string } {
  const wrong = sameProject(p, registry);
  if (wrong) return { error: wrong };
  if (!roomTabs(p).some((t) => t.id === roomId)) return { error: 'That room is not in this job.' };
  if (!validLocation(place.location)) return { error: 'That location is not a valid exchange location.' };
  const listed = registry.locations.find((r) => sameLocation(r.location, place.location));
  if (!listed) return { error: 'That location is not in the exchange registry.' };
  if (listed.retired) return { error: 'That location is retired in the exchange; pick its current one.' };
  const taken = Object.entries(p.exchange?.rooms ?? {}).find(([id, b]) => id !== roomId && sameLocation(b, listed.location));
  if (taken) return { error: `Another room of this job is already ${listed.roomName}.` };
  // A one-room job reports the placeholder 'room-1' until it has a stored id. The binding needs a permanent,
  // unique id, so the room gets one now (the placeholder is never kept as its identity).
  let base = p, id = roomId;
  if (roomId === PLACEHOLDER_ROOM) {
    id = uid('room');
    base = roomId === activeRoomId(p) ? { ...p, roomId: id } : { ...p, rooms: (p.rooms ?? []).map((r) => (r.id === roomId ? { ...r, id } : r)) };
  }
  const bound: BoundPlace = { ...listed.location, propertyName: listed.propertyName, floorName: listed.floorName, roomName: listed.roomName, boundAt: at };
  return { project: { ...base, exchange: { ...(p.exchange?.applications ? { applications: p.exchange.applications } : {}), authority: AUTHORITY, projectID: registry.projectID!, rooms: { ...(p.exchange?.rooms ?? {}), [id]: bound } } } };
}

export function unbindRoom(p: Project, roomId: string): Project {
  if (!p.exchange?.rooms[roomId]) return p;
  const rooms = { ...p.exchange.rooms };
  delete rooms[roomId];
  // The applied-scan history stays with the job even when no room is bound any more
  return { ...p, exchange: Object.keys(rooms).length || p.exchange.applications?.length ? { ...p.exchange, rooms } : undefined };
}

/** Check the file's binding against the registry (the authority). An empty list means it agrees. */
export function checkBinding(p: Project, registry: Registry): BindingIssue[] {
  const b = p.exchange;
  if (!b) return [];
  const out: BindingIssue[] = [];
  const bad = validateRegistry(registry);
  if (bad.length) return bad.map((message) => ({ kind: 'registry' as const, message }));
  if (b.authority !== AUTHORITY || registry.projectID !== b.projectID) out.push({ kind: 'project', message: 'This job is bound to a different exchange project than the workspace opened.' });
  if (b.projectID !== p.projectId) out.push({ kind: 'project', message: 'The binding names another design (its project ID differs from this job’s).' });
  // Checked against nothing else when the project differs: names and locations would be another project's
  if (out.length) return out;
  const rooms = new Set(roomTabs(p).map((t) => t.id));
  const seen = new Map<string, string>();
  for (const [roomId, place] of Object.entries(b.rooms)) {
    const listed = registry.locations.find((r) => sameLocation(r.location, place));
    if (roomId === PLACEHOLDER_ROOM) out.push({ kind: 'orphan', roomId, message: `${place.roomName} is bound under the temporary room id; unbind it and bind it again to give the room a permanent id.` });
    else if (!rooms.has(roomId)) out.push({ kind: 'orphan', roomId, message: `A room that is no longer in this job is still bound to ${place.roomName}.` });
    if (!validLocation(place) || !listed) out.push({ kind: 'unknown', roomId, message: `${place.roomName} is not in the exchange registry.` });
    else if (listed.retired) {
      const now = currentLocation(registry, place);
      out.push({ kind: 'retired', roomId, message: `${place.roomName} (${place.floorName}) was moved in the exchange${now ? ` to ${now.propertyName} › ${now.floorName} › ${now.roomName}` : ''}; bind the room to its current location.` });
    }
    else if (listed.propertyName !== place.propertyName || listed.floorName !== place.floorName || listed.roomName !== place.roomName)
      out.push({ kind: 'renamed', roomId, message: `Renamed in the exchange: now ${listed.propertyName} › ${listed.floorName} › ${listed.roomName}.` });
    const k = key(place);
    if (seen.has(k)) out.push({ kind: 'duplicate', roomId, message: `Two rooms of this job are bound to ${place.roomName}.` });
    seen.set(k, roomId);
  }
  return out;
}

/** Take the registry's current names for every bound room (the IDs never change). */
export function refreshNames(p: Project, registry: Registry): Project {
  // Only from this job's own, valid registry: another project's names are never taken
  if (!p.exchange || sameProject(p, registry)) return p;
  let changed = false;
  const rooms = Object.fromEntries(Object.entries(p.exchange.rooms).map(([id, b]) => {
    const r = registry.locations.find((x) => sameLocation(x.location, b) && !x.retired);
    if (!r || (r.propertyName === b.propertyName && r.floorName === b.floorName && r.roomName === b.roomName)) return [id, b];
    changed = true;
    return [id, { ...b, propertyName: r.propertyName, floorName: r.floorName, roomName: r.roomName }];
  }));
  return changed ? { ...p, exchange: { ...p.exchange, rooms } } : p;
}

/** Where a retired location's room is now: Codex keeps a moved room's roomID and retires the old tuple, so its
 *  one active location with the same roomID. Offered to the person; never applied on its own. */
export function currentLocation(registry: Registry, l: Location): RegistryRoom | undefined {
  if (validateRegistry(registry).length) return undefined;
  const active = registry.locations.filter((r) => !r.retired && r.location.roomID === l.roomID);
  return active.length === 1 ? active[0] : undefined;
}

/** A suggestion only: the active location whose room name matches this room's name (ignoring case), if exactly one does. */
export function suggestLocation(roomName: string, registry: Registry, taken: Location[] = []): RegistryRoom | undefined {
  if (validateRegistry(registry).length) return undefined;
  const n = roomName.trim().toLowerCase();
  const hits = registry.locations.filter((r) => !r.retired && r.roomName.trim().toLowerCase() === n && !taken.some((t) => sameLocation(t, r.location)));
  return hits.length === 1 ? hits[0] : undefined;
}

/** The property and floor a desktop room is bound to, for the outline (grouped by ID, labelled by name). */
export function placeOf(p: Project, roomId: string): { property?: { id: string; name: string }; floor?: { id: string; name: string } } {
  const b = p.exchange?.rooms[roomId];
  if (!b) return {};
  return { property: { id: b.propertyID, name: b.propertyName }, floor: { id: `${b.propertyID}/${b.floorID}`, name: b.floorName } };
}
